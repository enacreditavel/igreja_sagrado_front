import { ActionButton, BackIcon } from './portalTheme'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from './auth'
import { approveParticipation, getParticipationInbox, organizationType, participationLabel } from './participation'
import type { ParticipationInbox, ParticipationRequest } from './participation'

type Props = {
  token: string
  focusedId: string | null
  onBack: () => void
  onSessionEnd: (notice: string) => void
}

type InboxState =
  | { status: 'loading' | 'failed' | 'forbidden' }
  | { status: 'ready'; data: ParticipationInbox }

const expired = 'Sua sessão não é mais válida. Entre novamente para continuar.'
export function RequestsPage({ token, focusedId, onBack, onSessionEnd }: Props) {
  const [inbox, setInbox] = useState<InboxState>({ status: 'loading' })
  const [pendingApproval, setPendingApproval] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const highlighted = useRef<HTMLLIElement>(null)
  const reader = useRef<AbortController | null>(null)
  const mutation = useRef<AbortController | null>(null)

  const load = useCallback(async (foreground: boolean) => {
    if (mutation.current) return
    reader.current?.abort()
    const controller = new AbortController()
    reader.current = controller
    if (foreground) setRefreshing(true)
    try {
      const data = await getParticipationInbox(token, controller.signal, focusedId)
      if (!controller.signal.aborted) {
        setInbox({ status: 'ready', data })
        setError((message) => message === 'Não foi possível atualizar a lista.' ? '' : message)
      }
    } catch (failure) {
      if (controller.signal.aborted) return
      if (failure instanceof ApiError && failure.status === 401) {
        onSessionEnd(expired)
      } else if (failure instanceof ApiError && failure.status === 403) {
        setInbox({ status: 'forbidden' })
      } else if (foreground) {
        setInbox((current) => current.status === 'ready' ? current : { status: 'failed' })
        setError('Não foi possível atualizar a lista.')
      }
    } finally {
      if (!controller.signal.aborted) setRefreshing(false)
    }
  }, [focusedId, onSessionEnd, token])

  const highlightedId = inbox.status === 'ready' ? inbox.data.focused?.id : undefined
  useEffect(() => { if (highlightedId) highlighted.current?.focus() }, [highlightedId])

  useEffect(() => {
    heading.current?.focus()
    setInbox({ status: 'loading' })
    void load(true)
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') void load(false)
    }, 30_000)
    return () => {
      window.clearInterval(timer)
      reader.current?.abort()
      mutation.current?.abort()
    }
  }, [load])

  async function approve(request: ParticipationRequest) {
    if (mutation.current || request.status !== 'PENDING' || !request.canApprove) return
    reader.current?.abort()
    setRefreshing(false)
    const controller = new AbortController()
    mutation.current = controller
    setPendingApproval(request.id)
    setError('')
    setNotice('')

    try {
      const result = await approveParticipation(token, request.id, controller.signal)
      if (controller.signal.aborted) return
      setInbox((current) => current.status === 'ready' ? {
        status: 'ready',
        data: {
          requests: current.data.requests.map((item) => item.id === result.id ? { ...result, canApprove: false } : item),
          focused: current.data.focused?.id === result.id ? { ...result, canApprove: false } : current.data.focused,
        },
      } : current)
      setNotice('Solicitação aprovada.')
    } catch (failure) {
      if (controller.signal.aborted) return
      const status = failure instanceof ApiError ? failure.status : undefined
      if (status === 401) {
        onSessionEnd(expired)
      } else if (status === 403) {
        setError('Sua conta não pode aprovar esta solicitação.')
      } else if (status === 404 || status === 409) {
        setNotice('A solicitação mudou. A lista está sendo atualizada.')
      } else {
        setError('Não foi possível confirmar a aprovação.')
      }
    } finally {
      mutation.current = null
      if (!controller.signal.aborted) {
        setPendingApproval(null)
        void load(true)
      }
    }
  }

  return (
    <>
      <ActionButton className="portal-back" type="button" aria-label="Voltar para o perfil" onClick={onBack}
        disabled={pendingApproval !== null}><BackIcon /></ActionButton>
      <h1 id="page-title" ref={heading} tabIndex={-1}>Solicitações</h1>
      <div className="request-actions">
        <ActionButton className="secondary" type="button" disabled={refreshing || pendingApproval !== null} onClick={() => void load(true)}>
          {refreshing ? 'Atualizando…' : 'Atualizar'}
        </ActionButton>
      </div>
      {error && <p className="feedback" role="alert">{error}</p>}
      {notice && <p className="feedback success" role="status">{notice}</p>}
      {inbox.status === 'loading' && <p className="description" role="status">Carregando solicitações…</p>}
      {inbox.status === 'forbidden' && <p className="feedback" role="alert">Sua conta não tem acesso a esta área.</p>}
      {inbox.status === 'ready' && (
        <div className="management-grid">
          {focusedId && !inbox.data.focused && <p className="feedback" role="alert">Esta solicitação está indisponível ou você perdeu o acesso.</p>}
          <section className="management-card" aria-labelledby="requests-title">
            <h2 id="requests-title">Solicitações de participação</h2>
            {!inbox.data.focused && inbox.data.requests.length === 0 ? (
              <p className="description">Nenhuma solicitação disponível.</p>
            ) : (
              <ul className="user-list">
                {(inbox.data.focused ? [inbox.data.focused, ...inbox.data.requests] : inbox.data.requests).map((request) => (
                  <li className={request.id === highlightedId ? 'user-entry portal-highlight' : 'user-entry'} key={request.id}
                    ref={request.id === highlightedId ? highlighted : undefined} tabIndex={request.id === highlightedId ? -1 : undefined}>
                    <div className="user-identity">
                      <strong>{request.organization.name}</strong>
                      <span>{organizationType(request.organization.type)} · {participationLabel(request.status)}</span>
                      <span>{request.username}</span>
                    </div>
                    {request.status === 'PENDING' && request.canApprove && (
                      <ActionButton
                        className="secondary"
                        type="button"
                        aria-label={`Aprovar solicitação de ${request.username} para ${request.organization.name}`}
                        disabled={pendingApproval !== null || refreshing}
                        onClick={() => void approve(request)}
                      >
                        {pendingApproval === request.id ? 'Aprovando…' : 'Aprovar'}
                      </ActionButton>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </>
  )
}
