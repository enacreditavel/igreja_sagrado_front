import { ActionButton, PortalInput, PortalSelect, BackIcon } from './portalTheme'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError, request } from './auth'
import type { CurrentUser } from './auth'
import { getOrganizations, organizationType } from './participation'
import type { Membership, Organization } from './participation'
import { MembershipList, OrganizationPicker } from './OrganizationFields'
import { linksPath, PortalLink } from './PortalNavigation'
import type { Navigate } from './PortalNavigation'

export const profileManagementPath = '/perfil/gerenciar'
export const requestLinkPath = '/perfil/vinculos/solicitar'
type Props = { token: string; navigate: Navigate; onSessionEnd: (message: string) => void }

function headers(token: string) { return { Accept: 'application/json', Authorization: `Bearer ${token}` } }
function handleSession(error: unknown, end: Props['onSessionEnd']) {
  if (error instanceof ApiError && error.status === 401) { end('Entre novamente para continuar.'); return true }
  return false
}

const kinds = ['MOVEMENT', 'MUSIC_GROUP', 'PASTORAL', 'MINISTRY']

export function RequestLink({ token, navigate, user, onRequested, onSessionEnd }: Props & {
  user: CurrentUser
  onRequested: (membership: Membership) => void
}) {
  const [catalog, setCatalog] = useState<Organization[] | null>(null)
  const [type, setType] = useState('')
  const [id, setId] = useState('')
  const [result, setResult] = useState<Membership | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const mutation = useRef<AbortController | null>(null)
  const options = (catalog ?? []).filter((org) => org.type === type)
  const current = (user.memberships ?? []).find((membership) => membership.organization.id === id)

  useEffect(() => {
    const work = new AbortController()
    getOrganizations(token, work.signal).then((value) => { if (!work.signal.aborted) setCatalog(value) })
      .catch((failure) => { if (!work.signal.aborted && !handleSession(failure, onSessionEnd)) setError('Não foi possível carregar as organizações.') })
    return () => { work.abort(); mutation.current?.abort() }
  }, [token, onSessionEnd])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!id || current || mutation.current) return
    const work = new AbortController()
    mutation.current = work
    setPending(true); setError('')
    try {
      const response = await request('/api/v1/membership-requests', {
        method: 'POST', signal: work.signal, headers: { ...headers(token), 'Content-Type': 'application/json' },
        body: JSON.stringify({ organizationId: id }),
      })
      const membership: Membership = await response.json()
      if (!work.signal.aborted) { setResult(membership); onRequested(membership) }
    } catch (failure) {
      if (!work.signal.aborted && !handleSession(failure, onSessionEnd)) setError(failure instanceof ApiError && failure.status === 409
        ? 'Você já tem uma solicitação ou vínculo com essa organização.' : 'Não foi possível enviar a solicitação. Confira a organização e tente novamente.')
    } finally {
      mutation.current = null
      if (!work.signal.aborted) setPending(false)
    }
  }

  return <>
    <PortalLink className="portal-back" to={linksPath} navigate={navigate} label="Voltar para Meus vínculos"><BackIcon /></PortalLink>
    <h1 id="page-title">Solicitar vínculo</h1>
    {error && <p className="feedback" role="alert">{error}</p>}
    {!catalog && !error && <p role="status">Carregando organizações…</p>}
    {result ? <div className="portal-profile-links">
      <p className="feedback success" role="status">Solicitação enviada.</p>
      <MembershipList memberships={[current ?? result]} />
    </div> : catalog && <form className="portal-edit-form" onSubmit={(event) => void submit(event)}>
      <label>Tipo de organização<PortalSelect required value={type} disabled={pending} onChange={(event) => { setType(event.target.value); setId(''); setError('') }}>
        <option value="">Selecione o tipo</option>
        {kinds.map((value) => <option value={value} key={value}>{organizationType(value)}</option>)}
      </PortalSelect></label>
      {type && <OrganizationPicker options={options} value={id} required disabled={pending}
        onChange={(value) => { setId(value); setError('') }} />}
      {type && !options.length && <p>Nenhuma organização disponível neste tipo.</p>}
      {current && <MembershipList memberships={[current]} />}
      <ActionButton className="primary" disabled={!id || Boolean(current) || pending} type="submit">Enviar solicitação</ActionButton>
    </form>}
  </>
}
