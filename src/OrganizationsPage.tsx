import { ActionButton, PortalInput, PortalSelect, BackIcon } from './portalTheme'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError } from './auth'
import { listManagedOrganizations, organizationKinds, saveOrganization, setOrganizationActive } from './organizations'
import type { ManagedOrganization, OrganizationKind } from './organizations'
import { organizationType } from './participation'

type Props = { token: string; onBack: () => void; onSessionEnd: (message: string) => void }
type Catalog = { state: 'loading' | 'error' | 'forbidden' } | { state: 'ready'; items: ManagedOrganization[] }

function OrganizationForm({ items, organization, busy, onSave, onCancel }: {
  items: ManagedOrganization[]
  organization?: ManagedOrganization
  busy: boolean
  onSave: (name: string, type: OrganizationKind, movementId: string | null) => void
  onCancel?: () => void
}) {
  const [type, setType] = useState<OrganizationKind>(organization?.type ?? 'MOVEMENT')
  const movements = items.filter((item) => item.type === 'MOVEMENT' && (item.active || item.id === organization?.movementId))

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name') ?? '').trim()
    const movementId = type === 'MUSIC_GROUP' ? String(form.get('movementId') ?? '') || null : null
    if (name) onSave(name, type, movementId)
  }

  return (
    <form onSubmit={submit} className={organization ? 'inline-editor' : undefined}
      aria-label={organization ? `Editar ${organization.name}` : 'Criar organização'}>
      <fieldset disabled={busy}>
        <label className="field">Nome <PortalInput name="name" defaultValue={organization?.name ?? ''} maxLength={255} required /></label>
        <label className="field">Categoria
          <PortalSelect value={type} disabled={organization !== undefined} onChange={(event) => setType(event.target.value as OrganizationKind)}>
            {organizationKinds.map((kind) => <option value={kind} key={kind}>{organizationType(kind)}</option>)}
          </PortalSelect>
        </label>
        {type === 'MUSIC_GROUP' && (
          <label className="field">Movimento vinculado (opcional)
            <PortalSelect name="movementId" defaultValue={organization?.movementId ?? ''}>
              <option value="">Sem movimento vinculado</option>
              {movements.map((item) => <option value={item.id} key={item.id}>{item.name}{item.active ? '' : ' (arquivado)'}</option>)}
            </PortalSelect>
          </label>
        )}
        <ActionButton className="primary" type="submit">{organization ? 'Salvar alterações' : 'Criar organização'}</ActionButton>
        {onCancel && <ActionButton className="secondary" type="button" onClick={onCancel}>Cancelar</ActionButton>}
      </fieldset>
    </form>
  )
}

export function OrganizationsPage({ token, onBack, onSessionEnd }: Props) {
  const [catalog, setCatalog] = useState<Catalog>({ state: 'loading' })
  const [filter, setFilter] = useState<OrganizationKind | ''>('')
  const [filtered, setFiltered] = useState<Catalog>({ state: 'loading' })
  const [filterRevision, setFilterRevision] = useState(0)
  const [editing, setEditing] = useState<string | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [formKey, setFormKey] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const mutation = useRef<AbortController | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => { heading.current?.focus(); return () => mutation.current?.abort() }, [])
  useEffect(() => {
    const controller = new AbortController()
    listManagedOrganizations(token, controller.signal)
      .then((items) => { if (!controller.signal.aborted) setCatalog({ state: 'ready', items }) })
      .catch((failure) => {
        if (controller.signal.aborted) return
        if (failure instanceof ApiError && failure.status === 401) onSessionEnd('Sua sessão não é mais válida. Entre novamente.')
        else setCatalog({ state: failure instanceof ApiError && failure.status === 403 ? 'forbidden' : 'error' })
      })
    return () => controller.abort()
  }, [token, refresh, onSessionEnd])

  useEffect(() => {
    if (!filter) return
    const controller = new AbortController()
    listManagedOrganizations(token, controller.signal, { type: filter })
      .then((items) => { if (!controller.signal.aborted) setFiltered({ state: 'ready', items }) })
      .catch((failure) => {
        if (controller.signal.aborted) return
        if (failure instanceof ApiError && failure.status === 401) onSessionEnd('Sua sessão não é mais válida. Entre novamente.')
        else setFiltered({ state: failure instanceof ApiError && failure.status === 403 ? 'forbidden' : 'error' })
      })
    return () => controller.abort()
  }, [filter, token, refresh, filterRevision, onSessionEnd])

  function reload() {
    setCatalog({ state: 'loading' })
    setEditing(null)
    setRefresh((value) => value + 1)
  }

  async function change(operation: (signal: AbortSignal) => Promise<ManagedOrganization>, message: string, creating = false) {
    if (mutation.current) return
    const controller = new AbortController()
    mutation.current = controller
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const item = await operation(controller.signal)
      if (controller.signal.aborted) return
      setCatalog((current) => {
        if (current.state !== 'ready') return current
        const items = current.items.some((entry) => entry.id === item.id)
          ? current.items.map((entry) => entry.id === item.id ? item : entry) : [...current.items, item]
        return { state: 'ready', items }
      })
      setEditing(null)
      setFiltered({ state: 'loading' })
      setFilterRevision((value) => value + 1)
      if (creating) setFormKey((value) => value + 1)
      setNotice(message)
    } catch (failure) {
      if (controller.signal.aborted) return
      const status = failure instanceof ApiError ? failure.status : undefined
      if (status === 401) onSessionEnd('Sua sessão não é mais válida. Entre novamente.')
      else if (status === 404) {
        setError('A organização mudou ou não foi encontrada. A lista será atualizada.')
        reload()
      } else setError(status === 403 ? 'Sua conta não pode alterar esta organização.'
        : status === 409 ? 'A alteração conflita com o nome, o estado ou um vínculo existente.'
        : status === 400 ? 'Confira os dados e o movimento vinculado.'
        : 'Não foi possível alterar a organização. Confira o catálogo antes de tentar novamente.')
    } finally {
      mutation.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  const visibleCatalog = filter ? filtered : catalog
  return (
    <>
      <ActionButton className="portal-back" type="button" aria-label="Voltar para o perfil" disabled={busy} onClick={onBack}><BackIcon /></ActionButton>
      <h1 id="page-title" ref={heading} tabIndex={-1}>Gerenciar organizações</h1>
      {error && <p className="feedback" role="alert">{error}</p>}
      {notice && <p className="feedback success" role="status">{notice}</p>}
      {catalog.state === 'loading' && <p className="description" role="status">Carregando organizações…</p>}
      {catalog.state === 'forbidden' && <p className="feedback" role="alert">Sua conta não tem acesso à gestão de organizações.</p>}
      {catalog.state === 'error' && <p className="feedback" role="alert">Não foi possível carregar o catálogo. <ActionButton type="button" onClick={reload}>Tentar novamente</ActionButton></p>}
      {catalog.state === 'ready' && (
        <div className="management-grid">
          <section className="management-card">
            <h2>Criar organização</h2>
            <OrganizationForm key={formKey} items={catalog.items} busy={busy} onSave={(name, type, movementId) =>
              void change((signal) => saveOrganization(token, { name, type, movementId }, signal), 'Organização criada.', true)} />
          </section>
          <section className="management-card">
            <h2>Catálogo de organizações</h2>
            <label className="field">Filtrar por categoria
              <PortalSelect value={filter} disabled={busy} onChange={(event) => {
                setFiltered({ state: 'loading' })
                setEditing(null)
                setFilter(event.target.value as OrganizationKind | '')
                if (!event.target.value) setRefresh((value) => value + 1)
              }}>
                <option value="">Todas as organizações</option>
                {organizationKinds.map((kind) => <option value={kind} key={kind}>{organizationType(kind)}</option>)}
              </PortalSelect>
            </label>
            {visibleCatalog.state === 'loading' && <p className="description" role="status">Carregando organizações…</p>}
            {visibleCatalog.state === 'forbidden' && <p className="feedback" role="alert">Sua conta não tem acesso à lista filtrada.</p>}
            {visibleCatalog.state === 'error' && <p className="feedback" role="alert">Não foi possível aplicar o filtro. <ActionButton type="button" onClick={() => {
              setFiltered({ state: 'loading' })
              setFilterRevision((value) => value + 1)
            }}>Tentar novamente</ActionButton></p>}
            {visibleCatalog.state === 'ready' && visibleCatalog.items.length === 0 && <p className="description">Nenhuma organização nesta categoria.</p>}
            <ul className="user-list">
              {visibleCatalog.state === 'ready' && visibleCatalog.items.map((item) => {
                const musicMinistry = item.type === 'MINISTRY' && (item.name === 'Ministério de Música'
                  || catalog.items.some((entry) => entry.musicMinistryId === item.id))
                const movement = catalog.items.find((entry) => entry.id === item.movementId)
                const blocked = item.active ? musicMinistry || catalog.items.some((entry) => entry.active && entry.movementId === item.id)
                  : movement?.active === false
                return (
                  <li className="user-entry" key={item.id}>
                    <div className="user-identity">
                      <strong>{item.name}</strong>
                      <span>{organizationType(item.type)} · {item.active ? 'Ativa' : 'Arquivada'}</span>
                      {movement && <span>Movimento: {movement.name}</span>}
                      {item.type === 'MUSIC_GROUP' && <span>Ministério: {catalog.items.find((entry) => entry.id === item.musicMinistryId)?.name ?? 'Ministério de Música'}</span>}
                    </div>
                    <div className="user-actions">
                      <ActionButton className="secondary" type="button" disabled={busy} aria-label={`Editar ${item.name}`}
                        aria-expanded={editing === item.id} onClick={() => setEditing(editing === item.id ? null : item.id)}>Editar</ActionButton>
                      <ActionButton className="secondary" type="button" disabled={busy || blocked} aria-label={`${item.active ? 'Arquivar' : 'Reativar'} ${item.name}`}
                        onClick={() => void change((signal) => setOrganizationActive(token, item.id, !item.active, signal),
                          item.active ? 'Organização arquivada.' : 'Organização reativada.')}>{item.active ? 'Arquivar' : 'Reativar'}</ActionButton>
                      {blocked && <small className="field-hint">Alteração de estado bloqueada por uma dependência.</small>}
                    </div>
                    {editing === item.id && <OrganizationForm organization={item} items={catalog.items} busy={busy} onCancel={() => setEditing(null)}
                      onSave={(name, type, movementId) => void change((signal) => saveOrganization(token, { name, type, movementId }, signal, item.id),
                        'Organização atualizada.')} />}
                  </li>
                )
              })}
            </ul>
          </section>
        </div>
      )}
    </>
  )
}
