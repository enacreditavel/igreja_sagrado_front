import { ActionButton, PortalInput, BackIcon } from './portalTheme'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError } from './auth'
import { createProfile, getPermissions, getProfiles, isProtectedProfile, updateProfilePermissions } from './profiles'
import type { Permission, Profile } from './profiles'

type Props = {
  token: string
  backLabel: string
  onBack: () => void
  onSessionEnd: (notice: string) => void
}

type Catalog =
  | { status: 'loading' | 'failed' | 'forbidden' }
  | { status: 'ready'; profiles: Profile[]; permissions: Permission[] }

const permissionLabels: Record<string, string> = {
  USER_READ: 'Consultar usuários',
  FINANCE_READ: 'Consultar finanças',
  FINANCE_WRITE: 'Editar finanças',
  LITURGY_READ: 'Consultar liturgia',
  LITURGY_WRITE: 'Editar liturgia',
  MUSIC_READ: 'Consultar música',
  MUSIC_WRITE: 'Editar música',
  CALENDAR_READ: 'Consultar calendário',
  CALENDAR_WRITE: 'Editar calendário',
  NOTICE_READ: 'Consultar avisos',
  NOTICE_WRITE: 'Editar avisos',
  ROLE_HOMELANDER: 'Administração do sistema',
  HOMELANDER: 'Administração do sistema',
}

function permissionLabel(name: string) {
  return Object.hasOwn(permissionLabels, name) ? permissionLabels[name] : name
}

function PermissionOptions({ permissions, checkedIds = [] }: {
  permissions: Permission[]
  checkedIds?: string[]
}) {
  const checked = new Set(checkedIds)

  return (
    <fieldset className="choice-group">
      <legend>Permissões</legend>
      {permissions.length === 0
        ? <p className="field-hint">Nenhuma permissão disponível para seleção.</p>
        : permissions.map((permission) => (
          <label className="choice" key={permission.id}>
            <PortalInput type="checkbox" name="permissionIds" value={permission.id} defaultChecked={checked.has(permission.id)} />
            <span>{permissionLabel(permission.name)}</span>
          </label>
        ))}
    </fieldset>
  )
}

export function ProfilesPage({ token, backLabel, onBack, onSessionEnd }: Props) {
  const [catalog, setCatalog] = useState<Catalog>({ status: 'loading' })
  const [editing, setEditing] = useState<Profile | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ location: 'create' | 'edit' | 'list'; message: string } | null>(null)
  const [created, setCreated] = useState(false)
  const [updated, setUpdated] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const listHeading = useRef<HTMLHeadingElement>(null)
  const editHeading = useRef<HTMLHeadingElement>(null)
  const mutation = useRef<AbortController | null>(null)

  useEffect(() => {
    heading.current?.focus()
    return () => mutation.current?.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([getProfiles(token, controller.signal), getPermissions(token, controller.signal)])
      .then(([profiles, permissions]) => {
        if (!controller.signal.aborted) setCatalog({ status: 'ready', profiles, permissions })
      })
      .catch((failure) => {
        if (controller.signal.aborted) return
        controller.abort()
        if (failure instanceof ApiError && failure.status === 401) {
          onSessionEnd('Sua sessão não é mais válida. Entre novamente para continuar.')
        } else if (failure instanceof ApiError && failure.status === 403) {
          setCatalog({ status: 'forbidden' })
        } else {
          setCatalog({ status: 'failed' })
        }
      })
    return () => controller.abort()
  }, [token, refresh, onSessionEnd])

  useEffect(() => {
    if (editing) editHeading.current?.focus()
  }, [editing])

  function reload() {
    setEditing(null)
    setCatalog({ status: 'loading' })
    setRefresh((previous) => previous + 1)
  }

  function closeEditor() {
    setEditing(null)
    setError(null)
    listHeading.current?.focus()
  }

  async function submit(event: FormEvent<HTMLFormElement>, target?: Profile) {
    event.preventDefault()
    if (mutation.current || catalog.status !== 'ready' || (target && isProtectedProfile(target))) return

    const form = event.currentTarget
    const fields = new FormData(form)
    const name = String(fields.get('name') ?? '').trim()
    const selected = new Set(fields.getAll('permissionIds'))
    const permissionIds = catalog.permissions.filter(({ id }) => selected.has(id)).map(({ id }) => id)
    const report = (message: string) => setError({ location: target ? 'edit' : 'create', message })

    setError(null)
    setCreated(false)
    setUpdated(false)
    if (!target && !name) {
      report('Informe o nome do perfil.')
      return
    }

    const controller = new AbortController()
    mutation.current = controller
    setBusy(true)
    try {
      const profile = target
        ? await updateProfilePermissions(token, target.id, permissionIds, controller.signal)
        : await createProfile(token, name, permissionIds, controller.signal)
      if (controller.signal.aborted) return

      setCatalog((current) => {
        if (current.status !== 'ready') return current
        const profiles = target
          ? current.profiles.map((item) => item.id === profile.id ? profile : item)
          : [...current.profiles, profile]
        return { ...current, profiles }
      })
      if (target) {
        closeEditor()
        setUpdated(true)
      } else {
        form.reset()
        setCreated(true)
      }
    } catch (failure) {
      if (controller.signal.aborted) return
      const status = failure instanceof ApiError ? failure.status : undefined
      switch (status) {
        case 400:
          report(target
            ? 'A API rejeitou a seleção. Confira as permissões disponíveis.'
            : 'Confira o nome do perfil e as permissões selecionadas.')
          break
        case 401:
          onSessionEnd('Sua sessão não é mais válida. Entre novamente para continuar.')
          break
        case 403:
          setEditing(null)
          setCatalog({ status: 'forbidden' })
          heading.current?.focus()
          break
        case 404:
          if (target) {
            setError({ location: 'list', message: 'O perfil selecionado não foi encontrado.' })
            reload()
          } else {
            report('O serviço de criação de perfis está indisponível.')
          }
          break
        case 409:
          report('Já existe um perfil com esse nome.')
          break
        default:
          report('Não foi possível salvar o perfil. Atualize a página para conferir o resultado.')
      }
    } finally {
      mutation.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return (
    <>
      <ActionButton className="portal-back" type="button" aria-label={backLabel} onClick={onBack} disabled={busy}><BackIcon /></ActionButton>
      <h1 id="page-title" ref={heading} tabIndex={-1}>Gerenciar perfis</h1>

      <div className="management-feedback">
        {error?.location === 'list' && <p className="feedback" role="alert">{error.message}</p>}
        {catalog.status === 'loading' && <p className="description" role="status">Carregando perfis e permissões…</p>}
        {catalog.status === 'forbidden' && <p className="feedback" role="alert">Sua conta não tem permissão para gerenciar perfis.</p>}
        {catalog.status === 'failed' && (
          <>
            <p className="feedback" role="alert">Não foi possível carregar os perfis e as permissões.</p>
            <ActionButton className="secondary" type="button" onClick={reload}>Tentar novamente</ActionButton>
          </>
        )}
      </div>

      {catalog.status === 'ready' && (
        <div className="management-grid">
          <section className="management-card" aria-labelledby="create-profile-title">
            <h2 id="create-profile-title">Criar perfil</h2>
            <form onSubmit={(event) => void submit(event)} aria-labelledby="create-profile-title">
              <fieldset disabled={busy}>
                <div className="field">
                  <label htmlFor="profile-name">Nome do perfil</label>
                  <PortalInput id="profile-name" name="name" maxLength={255} required />
                </div>
                <PermissionOptions permissions={catalog.permissions} />
                {error?.location === 'create' && <p className="feedback" role="alert">{error.message}</p>}
                {created && <p className="feedback success" role="status">Perfil criado com sucesso.</p>}
                <ActionButton className="primary" type="submit">Criar perfil</ActionButton>
              </fieldset>
            </form>
          </section>

          <section className="management-card" aria-labelledby="profile-list-title">
            <h2 id="profile-list-title" ref={listHeading} tabIndex={-1}>Perfis cadastrados</h2>
            {updated && <p className="feedback success" role="status">Permissões atualizadas.</p>}
            {catalog.profiles.length === 0 && <p className="description">Nenhum perfil cadastrado.</p>}
            <ul className="user-list">
              {catalog.profiles.map((profile) => {
                const protectedProfile = isProtectedProfile(profile)
                const selected = editing?.id === profile.id
                return (
                  <li key={profile.id} className="user-entry">
                    <div className="user-identity">
                      <strong>{profile.name}</strong>
                      {protectedProfile && <span>Perfil protegido</span>}
                      {profile.permissions.length > 0 ? (
                        <ul className="permissions">
                          {profile.permissions.map((permission) => (
                            <li key={permission.id}>{permissionLabel(permission.name)}</li>
                          ))}
                        </ul>
                      ) : <span>Nenhuma permissão atribuída.</span>}
                    </div>
                    {!protectedProfile && (
                      <ActionButton
                        className="secondary"
                        type="button"
                        aria-label={`Editar permissões de ${profile.name}`}
                        aria-expanded={selected}
                        aria-controls={selected ? 'permission-editor' : undefined}
                        disabled={busy}
                        onClick={() => {
                          if (selected) {
                            closeEditor()
                          } else {
                            setError(null)
                            setUpdated(false)
                            setEditing(profile)
                          }
                        }}
                      >Editar permissões</ActionButton>
                    )}
                    {selected && !protectedProfile && (
                      <form
                        id="permission-editor"
                        className="inline-editor"
                        onSubmit={(event) => void submit(event, profile)}
                        aria-labelledby="permission-editor-title"
                      >
                        <h3 id="permission-editor-title" ref={editHeading} tabIndex={-1}>Permissões de {profile.name}</h3>
                        <fieldset disabled={busy}>
                          <PermissionOptions permissions={catalog.permissions} checkedIds={profile.permissions.map(({ id }) => id)} />
                          {error?.location === 'edit' && <p className="feedback" role="alert">{error.message}</p>}
                          <ActionButton className="primary" type="submit">Salvar permissões</ActionButton>
                          <ActionButton className="secondary" type="button" onClick={closeEditor}>Cancelar</ActionButton>
                        </fieldset>
                      </form>
                    )}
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
