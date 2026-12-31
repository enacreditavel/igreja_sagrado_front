import { ActionButton } from './portalTheme'
import CloseRounded from '@mui/icons-material/CloseRounded'
import { useEffect, useRef, useState } from 'react'
import { ApiError, request } from './auth'
import { calendarUrl, formatDateTime } from './calendar/types'
import { calendarEntryLabel } from './calendar/labels'
import { requestsPath } from './participation'
import { PortalIcon, PortalLink } from './PortalNavigation'
import type { Navigate } from './PortalNavigation'

type PortalNotification = {
  id: string
  type: string
  targetType: 'MEMBERSHIP_REQUEST' | 'CALENDAR_EVENT'
  targetId: string
  accessible: boolean
  title: string | null
  createdAt: string
  responseDeadline: string | null
  actorName: string | null
  readAt: string | null
}

function markRead(token: string, id: string, options: Pick<RequestInit, 'keepalive' | 'signal'> = {}) {
  return request(`/api/v1/notifications/${encodeURIComponent(id)}/read`, {
    ...options, method: 'PUT', headers: { Authorization: `Bearer ${token}` },
  })
}

export function NotificationCenter({ token, navigate, onSessionEnd, initialOpen, route }: {
  token: string
  navigate: Navigate
  onSessionEnd: (message: string) => void
  initialOpen: boolean
  route: string
}) {
  const [items, setItems] = useState<PortalNotification[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [open, setOpen] = useState(initialOpen)
  const [loading, setLoading] = useState(false)
  const [marking, setMarking] = useState(false)
  const [markError, setMarkError] = useState('')
  const [markNotice, setMarkNotice] = useState('')
  const bulk = useRef<AbortController | null>(null)
  const anchor = useRef<HTMLDivElement>(null)
  const bell = useRef<HTMLButtonElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  useEffect(() => { setOpen(initialOpen) }, [initialOpen, route])
  useEffect(() => () => bulk.current?.abort(), [token])

  useEffect(() => {
    if (!open) return
    close.current?.focus()
    function dismiss(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        setOpen(false); bell.current?.focus()
      }
    }
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !anchor.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('keydown', dismiss)
    document.addEventListener('pointerdown', outside)
    return () => {
      document.removeEventListener('keydown', dismiss)
      document.removeEventListener('pointerdown', outside)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    setLoading(true)
    request('/api/v1/notifications', {
      signal: controller.signal,
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
    }).then((response) => response.json()).then((result: PortalNotification[]) => {
      if (controller.signal.aborted) return
      setFailed(false)
      setItems((previous) => {
        const confirmed = new Map(previous?.filter(({ readAt }) => readAt).map(({ id, readAt }) => [id, readAt]))
        return result.map((item) => ({
          ...item, readAt: item.readAt ?? confirmed.get(item.id) ?? null,
        }))
      })
    }).catch((failure) => {
      if (controller.signal.aborted) return
      if (failure instanceof ApiError && failure.status === 401) onSessionEnd('Entre novamente para consultar as notificações.')
      else setFailed(true)
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [attempt, onSessionEnd, open, token])

  const unread = items?.filter(({ readAt }) => !readAt) ?? []

  async function markAll() {
    if (loading || bulk.current || unread.length === 0) return
    const work = new AbortController()
    bulk.current = work
    setMarking(true)
    setMarkError('')
    setMarkNotice('')
    const marked = new Set<string>()
    let failedCount = 0
    try {
      for (let start = 0; start < unread.length && !work.signal.aborted; start += 6) {
        const group = unread.slice(start, start + 6)
        const results = await Promise.allSettled(group.map(({ id }) => markRead(token, id, { signal: work.signal })))
        if (work.signal.aborted) return
        if (results.some((result) => result.status === 'rejected' && result.reason instanceof ApiError && result.reason.status === 401)) {
          onSessionEnd('Entre novamente para marcar as notificações.')
          return
        }
        results.forEach((result, index) => {
          if (result.status === 'fulfilled') marked.add(group[index].id)
          else failedCount++
        })
      }
      if (work.signal.aborted) return
      const readAt = new Date().toISOString()
      setItems((previous) => previous?.map((item) => !item.readAt && marked.has(item.id) ? { ...item, readAt } : item) ?? null)
      if (failedCount) setMarkError('Alguns avisos continuam como não lidos. Tente novamente.')
      else setMarkNotice('Todos os avisos foram marcados como lidos.')
    } finally {
      bulk.current = null
      if (!work.signal.aborted) setMarking(false)
    }
  }

  function follow(item: PortalNotification, target: string) {
    if (!item.readAt) {
      void markRead(token, item.id, { keepalive: true }).then(() => {
        const readAt = new Date().toISOString()
        setItems((previous) => previous?.map((notice) => notice.id === item.id && !notice.readAt ? { ...notice, readAt } : notice) ?? null)
      }).catch(() => {})
    }
    setOpen(false)
    navigate(target)
  }

  return <div className="portal-notifications" ref={anchor}>
    <ActionButton ref={bell} type="button" className="portal-bell" aria-label="Central de notificações"
      aria-expanded={open} aria-controls="portal-notification-panel" onClick={() => setOpen(!open)}>
      <PortalIcon name="bell" />
    </ActionButton>
    {open && <section id="portal-notification-panel" className="portal-popover" aria-labelledby="portal-notification-title">
    <header className="portal-popover-heading">
      <h2 id="portal-notification-title">Notificações</h2>
      <ActionButton ref={close} type="button" className="portal-icon-button" aria-label="Fechar notificações"
        onClick={() => { setOpen(false); bell.current?.focus() }}><CloseRounded fontSize="small" /></ActionButton>
    </header>
    {!failed && Boolean(items?.length) && <div className="portal-popover-actions">
      <ActionButton className="secondary" type="button" disabled={loading || marking || unread.length === 0} onClick={() => void markAll()}>
        {marking ? 'Marcando como lidas…' : 'Marcar todas como lidas'}
      </ActionButton>
      <span className="sr-only" role="status">{markNotice}</span>
      {markError && <p className="feedback" role="alert">{markError}</p>}
    </div>}
    {failed ? <>
      <p className="feedback" role="alert">Não foi possível carregar as notificações.</p>
      <ActionButton className="secondary" type="button" onClick={() => { setFailed(false); setAttempt((value) => value + 1) }}>Tentar novamente</ActionButton>
    </> : items === null ? <p className="description" role="status">Carregando notificações…</p>
      : items.length === 0 ? <p className="description">Nenhuma notificação disponível.</p>
      : <ul className="portal-inbox">
        {items.map((item) => {
          const membership = item.targetType === 'MEMBERSHIP_REQUEST'
          const label = membership ? 'Solicitação de vínculo' : calendarEntryLabel(item.type)
          const target = membership ? `${requestsPath}?pedido=${encodeURIComponent(item.targetId)}` : calendarUrl('todos', item.targetId)
          return <li key={item.id} className={item.readAt ? 'notice-read' : 'notice-unread'}>
            <strong>{!item.readAt && <span className="notice-new"><span aria-hidden="true">●</span><span className="sr-only">Novo aviso </span></span>}
              {item.accessible && item.title ? item.title : label}</strong>
            {item.accessible && item.title && <span>{label}</span>}
            {item.accessible && item.actorName && <span>{item.actorName}</span>}
            <time dateTime={item.createdAt}>{formatDateTime(item.createdAt)}</time>
            {item.accessible && item.responseDeadline && <span>Prazo da equipe <time dateTime={item.responseDeadline}>{formatDateTime(item.responseDeadline)}</time></span>}
            {!item.accessible && <span>{membership ? 'Solicitação indisponível.' : 'Evento indisponível ou sem acesso.'}</span>}
            <PortalLink className="portal-row" to={target} navigate={(path) => follow(item, path)}>
              {membership ? 'Abrir solicitação' : 'Abrir no calendário'}<span aria-hidden="true">›</span>
            </PortalLink>
          </li>
        })}
      </ul>}
    </section>}
  </div>
}
