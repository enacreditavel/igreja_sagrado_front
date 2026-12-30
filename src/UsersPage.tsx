import { ActionButton, PortalInput, PortalSelect, BackIcon } from './portalTheme'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError, hasCapability } from './auth'
import type { CurrentUser } from './auth'
import { DeleteUserDialog } from './DeleteUserDialog'
import { AccountForm } from './RegistrationPage'
import type { RegistrationAccount } from './registration'
import { MembershipList } from './OrganizationFields'
import { getMemberships, getOrganizations, membershipRoleLabel, organizationLeadership, organizationType, participationLabel, updateMembershipRole } from './participation'
import type { Membership } from './participation'
import { getProfiles, isProtectedProfile } from './profiles'
import type { Profile, ProfileSummary } from './profiles'
import { createUser, deleteUser, getUsers, isDeletionEligible, replaceUserProfiles, resetPassword, updateParishRole } from './users'
import type { User } from './users'

type Props = {
  token: string
  actor: CurrentUser
  onBack: () => void
  onManageProfiles: () => void
  onSessionEnd: (notice: string) => void
}

type UserList =
  | { status: 'loading' | 'failed' | 'forbidden' }
  | { status: 'ready'; users: User[] }

type Feedback = { location: 'create' | 'reset' | 'profiles' | 'access' | 'list'; message: string }
type AccessKind = 'coordination' | 'parish-role'
type UserEditor = { user: User; kind: 'password' | 'profiles' | AccessKind }
type ProfileChoices = { status: 'loading' | 'failed' } | { status: 'ready'; profiles: Profile[] }
type Resource<T> = { status: 'loading' | 'failed' } | { status: 'ready'; items: T[] }

const permissionError = 'Sua conta não tem permissão para gerenciar usuários.'
const sessionExpired = 'Sua sessão não é mais válida. Entre novamente para continuar.'

function passwordError(password: string, confirmation: string) {
  if (!password.trim() || [...password].length < 8 || new TextEncoder().encode(password).length > 72) {
    return 'Use uma senha de pelo menos 8 caracteres e até 72 bytes em UTF-8.'
  }

  return password === confirmation ? '' : 'As senhas informadas estão diferentes.'
}

function PasswordFields({ prefix, label }: { prefix: string; label: string }) {
  return (
    <>
      <div className="field">
        <label htmlFor={`${prefix}-password`}>{label}</label>
        <PortalInput
          id={`${prefix}-password`}
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          aria-describedby={`${prefix}-password-hint`}
          required
        />
        <small className="field-hint" id={`${prefix}-password-hint`}>Pelo menos 8 caracteres e até 72 bytes em UTF-8.</small>
      </div>
      <div className="field">
        <label htmlFor={`${prefix}-confirmation`}>Confirmar senha</label>
        <PortalInput id={`${prefix}-confirmation`} name="confirmation" type="password" autoComplete="new-password" required />
      </div>
    </>
  )
}

function selectableProfiles(profiles: Profile[], assigned: ProfileSummary[]) {
  const protectedIds = new Set(assigned.filter(isProtectedProfile).map(({ id }) => id))
  return profiles.filter((profile) => !isProtectedProfile(profile) && !protectedIds.has(profile.id))
}

function ProfileOptions({ profiles, assigned }: { profiles: Profile[]; assigned: ProfileSummary[] }) {
  const assignedIds = new Set(assigned.map(({ id }) => id))
  const protectedProfiles = new Map(
    [...profiles, ...assigned].filter(isProtectedProfile).map((profile) => [profile.id, profile]),
  )
  const selectable = selectableProfiles(profiles, assigned)

  return (
    <fieldset className="choice-group">
      <legend>Perfis do usuário</legend>
      {[...protectedProfiles.values()].map((profile) => (
        <label className="choice" key={profile.id}>
          <PortalInput type="checkbox" checked={assignedIds.has(profile.id)} disabled />
          <span>{profile.name} (protegido)</span>
        </label>
      ))}
      {selectable.map((profile) => (
        <label className="choice" key={profile.id}>
          <PortalInput type="checkbox" name="profileIds" value={profile.id} defaultChecked={assignedIds.has(profile.id)} />
          <span>{profile.name}</span>
        </label>
      ))}
      {selectable.length === 0 && <p className="field-hint">Nenhum perfil disponível para atribuição.</p>}
    </fieldset>
  )
}

export function UsersPage({ token, actor, onBack, onManageProfiles, onSessionEnd }: Props) {
  const [list, setList] = useState<UserList>({ status: 'loading' })
  const [editor, setEditor] = useState<UserEditor | null>(null)
  const [accessMembershipId, setAccessMembershipId] = useState('')
  const [choices, setChoices] = useState<ProfileChoices>({ status: 'loading' })
  const [profileRefresh, setProfileRefresh] = useState(0)
  const [refresh, setRefresh] = useState(0)
  const [busy, setBusy] = useState<'reset' | 'profiles' | 'access' | null>(null)
  const [creating, setCreating] = useState(false)
  const [deleting, setDeleting] = useState<User | null>(null)
  const deleteTrigger = useRef<HTMLButtonElement>(null)
  const [memberships, setMemberships] = useState<Resource<Membership>>({ status: 'loading' })
  const [membershipRefresh, setMembershipRefresh] = useState(0)
  const [error, setError] = useState<Feedback | null>(null)
  const [notice, setNotice] = useState<Feedback | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const listHeading = useRef<HTMLHeadingElement>(null)
  const profileHeading = useRef<HTMLHeadingElement>(null)
  const accessHeading = useRef<HTMLHeadingElement>(null)
  const mutation = useRef<AbortController | null>(null)
  const supportsMemberships = actor.parishRole !== undefined
  const mayManageProfiles = hasCapability(actor, 'MANAGE_PROFILES')
  const mayAssignCoordinator = hasCapability(actor, 'ASSIGN_COORDINATORS')
    && (actor.parishRole === 'ADMIN' || actor.parishRole === 'SUPERUSER')
  const mayAssignAdmin = hasCapability(actor, 'ASSIGN_ADMIN') && actor.parishRole === 'SUPERUSER'

  useEffect(() => {
    heading.current?.focus()
    return () => mutation.current?.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    getUsers(token, controller.signal)
      .then((users) => {
        if (!controller.signal.aborted) setList({ status: 'ready', users })
      })
      .catch((failure) => {
        if (controller.signal.aborted) return
        if (failure instanceof ApiError && failure.status === 401) {
          onSessionEnd(sessionExpired)
        } else if (failure instanceof ApiError && failure.status === 403) {
          setList({ status: 'forbidden' })
        } else {
          setList({ status: 'failed' })
        }
      })
    return () => controller.abort()
  }, [token, refresh, onSessionEnd])

  const loadOrganizations = useCallback(async (signal: AbortSignal) => {
    try {
      return await getOrganizations(token, signal)
    } catch (failure) {
      if (!signal.aborted && failure instanceof ApiError && failure.status === 401) onSessionEnd(sessionExpired)
      throw failure
    }
  }, [token, onSessionEnd])

  useEffect(() => {
    if (!supportsMemberships) return

    const controller = new AbortController()
    getMemberships(token, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setMemberships({ status: 'ready', items })
      })
      .catch((failure) => {
        if (controller.signal.aborted) return
        if (failure instanceof ApiError && failure.status === 401) onSessionEnd(sessionExpired)
        else setMemberships({ status: 'failed' })
      })
    return () => controller.abort()
  }, [token, membershipRefresh, onSessionEnd, supportsMemberships])

  useEffect(() => {
    if (editor?.kind === 'password') document.getElementById('reset-password')?.focus()
    if (editor?.kind === 'profiles') profileHeading.current?.focus()
    if (editor?.kind === 'coordination' || editor?.kind === 'parish-role') accessHeading.current?.focus()
  }, [editor])

  useEffect(() => {
    if (editor?.kind !== 'profiles') return

    const controller = new AbortController()
    getProfiles(token, controller.signal)
      .then((profiles) => {
        if (!controller.signal.aborted) setChoices({ status: 'ready', profiles })
      })
      .catch((failure) => {
        if (controller.signal.aborted) return
        if (failure instanceof ApiError && failure.status === 401) {
          onSessionEnd(sessionExpired)
        } else if (failure instanceof ApiError && failure.status === 403) {
          setEditor(null)
          setList({ status: 'forbidden' })
          heading.current?.focus()
        } else {
          setChoices({ status: 'failed' })
        }
      })
    return () => controller.abort()
  }, [token, editor, profileRefresh, onSessionEnd])

  function reloadUsers() {
    setList({ status: 'loading' })
    setRefresh((previous) => previous + 1)
  }

  function reloadMemberships() {
    setMemberships({ status: 'loading' })
    setMembershipRefresh((previous) => previous + 1)
  }

  function closeEditor() {
    setEditor(null)
    setError(null)
    listHeading.current?.focus()
  }

  function handleAccessFailure(status?: number) {
    if (status === 401) {
      onSessionEnd(sessionExpired)
      return true
    }
    if (status === 403) {
      setEditor(null)
      setList({ status: 'forbidden' })
      heading.current?.focus()
      return true
    }
    return false
  }

  async function submit(event: FormEvent<HTMLFormElement>, target: User) {
    event.preventDefault()
    if (mutation.current) return
    const form = new FormData(event.currentTarget)
    const password = String(form.get('password') ?? '')
    const invalidPassword = passwordError(password, String(form.get('confirmation') ?? ''))
    setNotice(null)
    setError(null)
    if (invalidPassword) {
      setError({ location: 'reset', message: invalidPassword })
      return
    }

    const controller = new AbortController()
    mutation.current = controller
    setBusy('reset')
    try {
      await resetPassword(token, target.id, password, controller.signal)
      if (controller.signal.aborted) return
      if (target.id === actor.id) {
        onSessionEnd('Sua senha foi redefinida. Entre novamente com a nova senha.')
        return
      }
      closeEditor()
      setNotice({ location: 'list', message: 'Senha redefinida. As sessões anteriores dessa conta foram encerradas.' })
    } catch (failure) {
      if (controller.signal.aborted) return
      const status = failure instanceof ApiError ? failure.status : undefined
      if (handleAccessFailure(status)) return
      if (status === 404) {
        closeEditor()
        setError({ location: 'list', message: 'O usuário selecionado não foi encontrado. A lista será atualizada.' })
        reloadUsers()
      } else {
        setError({ location: 'reset', message: status === 400 ? 'Confira a nova senha e tente novamente.'
          : 'Não foi possível concluir a operação. Atualize a página para conferir o resultado.' })
      }
    } finally {
      mutation.current = null
      if (!controller.signal.aborted) setBusy(null)
    }
  }

  async function submitAccount(account: RegistrationAccount, organizationIds: string[], signal: AbortSignal) {
    try {
      const user = await createUser(token, { ...account, organizationIds }, signal)
      if (signal.aborted) return
      setList((current) => current.status === 'ready'
        ? { status: 'ready', users: [...current.users.filter((item) => item.id !== user.id), user] }
        : current)
      if (organizationIds.length > 0) reloadMemberships()
      setNotice({ location: 'list', message: organizationIds.length > 0
        ? 'Usuário criado. As solicitações de participação estão pendentes.' : 'Usuário criado com sucesso.' })
      setCreating(false)
      listHeading.current?.focus()
    } catch (failure) {
      if (!signal.aborted && failure instanceof ApiError && failure.status === 401) onSessionEnd(sessionExpired)
      throw failure
    }
  }

  function canDelete(user: User) {
    return actor.parishRole === 'SUPERUSER' && hasCapability(actor, 'DELETE_USERS') && isDeletionEligible(user, actor.id)
  }

  async function confirmDelete(user: User, username: string, password: string, signal: AbortSignal) {
    if (!canDelete(user)) return
    try {
      await deleteUser(token, user.id, username, password, signal)
      if (signal.aborted) return
      setDeleting(null)
      setEditor((current) => current?.user.id === user.id ? null : current)
      setList((current) => current.status === 'ready'
        ? { status: 'ready', users: current.users.filter((item) => item.id !== user.id) } : current)
      setNotice({ location: 'list', message: 'Usuário apagado.' })
      listHeading.current?.focus()
    } catch (failure) {
      if (signal.aborted) return
      if (failure instanceof ApiError && failure.status === 401) {
        onSessionEnd(sessionExpired)
      } else if (failure instanceof ApiError && failure.status === 404) {
        setDeleting(null)
        setError({ location: 'list', message: 'A conta não foi encontrada. A lista será atualizada.' })
        reloadUsers()
      } else {
        throw failure
      }
    }
  }

  async function submitProfiles(event: FormEvent<HTMLFormElement>, user: User) {
    event.preventDefault()
    if (mutation.current || choices.status !== 'ready' || !mayManageProfiles) return

    const selected = new Set(new FormData(event.currentTarget).getAll('profileIds'))
    const profileIds = selectableProfiles(choices.profiles, user.profiles ?? [])
      .filter(({ id }) => selected.has(id))
      .map(({ id }) => id)
    const controller = new AbortController()
    mutation.current = controller
    setBusy('profiles')
    setError(null)
    setNotice(null)

    try {
      const updatedUser = await replaceUserProfiles(token, user.id, profileIds, controller.signal)
      if (controller.signal.aborted) return
      setList((current) => current.status === 'ready'
        ? { status: 'ready', users: current.users.map((item) => item.id === updatedUser.id ? updatedUser : item) }
        : current)
      closeEditor()
      setNotice({ location: 'list', message: 'Perfis do usuário atualizados.' })
    } catch (failure) {
      if (controller.signal.aborted) return
      const status = failure instanceof ApiError ? failure.status : undefined
      if (handleAccessFailure(status)) return

      if (status === 404) {
        closeEditor()
        setError({ location: 'list', message: 'O usuário selecionado não foi encontrado. A lista será atualizada.' })
        reloadUsers()
      } else {
        setError({
          location: 'profiles',
          message: status === 400
            ? 'A API rejeitou a seleção. Atualize a lista de perfis e confira as opções.'
            : 'Não foi possível salvar os perfis. Atualize a página para conferir o resultado.',
        })
      }
    } finally {
      mutation.current = null
      if (!controller.signal.aborted) setBusy(null)
    }
  }

  async function submitAccess(event: FormEvent<HTMLFormElement>, user: User, kind: AccessKind) {
    event.preventDefault()
    if (mutation.current) return
    const fields = new FormData(event.currentTarget)
    const membership = memberships.status === 'ready'
      ? memberships.items.find((item) => item.userId === user.id && item.id === fields.get('membershipId') && item.status === 'APPROVED')
      : undefined
    const role = fields.get('role')
    const parishRole = fields.get('parishRole')
    const leadership = membership ? organizationLeadership(membership.organization.type) : undefined
    if (kind === 'coordination' && (!mayAssignCoordinator || !membership || (role !== 'MEMBER' && role !== leadership))) return
    if (kind === 'parish-role' && (!mayAssignAdmin || !user.parishRole || user.parishRole === 'SUPERUSER' || (parishRole !== 'USER' && parishRole !== 'ADMIN'))) return

    const controller = new AbortController()
    mutation.current = controller
    setBusy('access')
    setError(null)
    setNotice(null)
    try {
      if (kind === 'coordination' && membership && (role === 'MEMBER' || role === 'COORDINATOR' || role === 'LEADER')) {
        const updated = await updateMembershipRole(token, membership.id, role, controller.signal)
        if (controller.signal.aborted) return
        setMemberships((current) => current.status === 'ready'
          ? { status: 'ready', items: current.items.map((item) => item.id === updated.id ? updated : item) }
          : current)
      } else if (parishRole === 'USER' || parishRole === 'ADMIN') {
        const updated = await updateParishRole(token, user.id, parishRole, controller.signal)
        if (controller.signal.aborted) return
        setList((current) => current.status === 'ready'
          ? { status: 'ready', users: current.users.map((item) => item.id === updated.id ? updated : item) }
          : current)
      }
      closeEditor()
      setNotice({ location: 'list', message: kind === 'coordination' ? 'Cargo na organização atualizado.' : 'Perfil paroquial atualizado.' })
    } catch (failure) {
      if (controller.signal.aborted) return
      const status = failure instanceof ApiError ? failure.status : undefined
      if (status === 401) {
        onSessionEnd(sessionExpired)
      } else if (status === 404 || status === 409) {
        closeEditor()
        setError({ location: 'list', message: 'O vínculo ou o perfil mudou. Confira o estado atualizado.' })
        if (kind === 'coordination') reloadMemberships()
        else reloadUsers()
      } else {
        setError({
          location: 'access',
          message: status === 403 ? 'Sua conta não tem permissão para fazer esta atribuição.'
            : status === 400 ? 'A API rejeitou a atribuição. Confira os dados.'
            : 'Não foi possível confirmar a atribuição.',
        })
      }
    } finally {
      mutation.current = null
      if (!controller.signal.aborted) setBusy(null)
    }
  }

  function chooseEditor(user: User, kind: UserEditor['kind']) {
    setAccessMembershipId('')
    if (editor?.user.id === user.id && editor.kind === kind) {
      closeEditor()
      return
    }
    setError(null)
    setNotice(null)
    if (kind === 'profiles') setChoices({ status: 'loading' })
    setEditor({ user, kind })
  }

  function reloadChoices() {
    setChoices({ status: 'loading' })
    setError(null)
    setProfileRefresh((previous) => previous + 1)
  }

  return (
    <>
      <ActionButton className="portal-back" type="button" aria-label="Voltar para o perfil" onClick={onBack} disabled={busy !== null}><BackIcon /></ActionButton>
      <h1 id="page-title" ref={heading} tabIndex={-1}>Gerenciar usuários</h1>
      {mayManageProfiles && (
        <ActionButton className="management-action secondary" type="button" onClick={onManageProfiles} disabled={busy !== null}>
          Gerenciar perfis
        </ActionButton>
      )}

      <div className="management-feedback">
        {error?.location === 'list' && <p className="feedback" role="alert">{error.message}</p>}
        {list.status === 'loading' && <p className="description" role="status">Carregando usuários…</p>}
        {list.status === 'forbidden' && <p className="feedback" role="alert">{permissionError}</p>}
        {list.status === 'failed' && (
          <>
            <p className="feedback" role="alert">Não foi possível carregar os usuários.</p>
            <ActionButton className="secondary" type="button" onClick={reloadUsers}>Tentar novamente</ActionButton>
          </>
        )}
      </div>

      {list.status === 'ready' && (
        <div className="management-grid">
          <section className="management-card" aria-labelledby="create-title">
            <h2 id="create-title">Criar usuário</h2>
            {creating ? <AccountForm onExit={() => setCreating(false)} exitLabel="Cancelar cadastro"
              loadOrganizations={loadOrganizations} onSubmit={submitAccount}
              organizationHint="Cada seleção cria uma solicitação pendente para a organização." />
              : <ActionButton className="primary" type="button" onClick={() => setCreating(true)}>Cadastrar usuário</ActionButton>}
          </section>

          <section className="management-card" aria-labelledby="users-title">
            <h2 id="users-title" ref={listHeading} tabIndex={-1}>Usuários cadastrados</h2>
            {notice?.location === 'list' && <p className="feedback success" role="status">{notice.message}</p>}
            {supportsMemberships && memberships.status === 'loading' && <p className="field-hint" role="status">Carregando vínculos…</p>}
            {supportsMemberships && memberships.status === 'failed' && (
              <>
                <p className="feedback" role="alert">Não foi possível carregar os vínculos.</p>
                <ActionButton className="secondary" type="button" onClick={reloadMemberships}>Recarregar vínculos</ActionButton>
              </>
            )}
            {list.users.length === 0 ? (
              <p className="description">Nenhum usuário cadastrado.</p>
            ) : (
              <ul className="user-list">
                {list.users.map((user) => {
                  const passwordSelected = editor?.user.id === user.id && editor.kind === 'password'
                  const profilesSelected = editor?.user.id === user.id && editor.kind === 'profiles'
                  const accessKind = editor?.user.id === user.id && (editor.kind === 'coordination' || editor.kind === 'parish-role')
                    ? editor.kind : null
                  const assignedProfiles = user.profiles ?? []
                  const userMemberships = memberships.status === 'ready' ? memberships.items.filter((item) => item.userId === user.id) : []
                  const activeMemberships = userMemberships.filter((item) => item.status === 'APPROVED')

                  return (
                    <li key={user.id} className="user-entry">
                      <div className="user-identity">
                        <strong>{user.name}</strong>
                        <span>{user.username}</span>
                        <span>{user.email}</span>
                        {user.parishRole && <span>Perfil paroquial: {participationLabel(user.parishRole)}</span>}
                        <span>Perfis: {assignedProfiles.length === 0
                          ? 'Nenhum'
                          : assignedProfiles.map((profile) =>
                            isProtectedProfile(profile) ? `${profile.name} (protegido)` : profile.name).join(', ')}</span>
                        {memberships.status === 'ready' && <MembershipList memberships={userMemberships} />}
                      </div>
                      <div className="user-actions">
                        {mayManageProfiles && <ActionButton
                          className="secondary"
                          type="button"
                          aria-label={`Atribuir perfis a ${user.name} (${user.username})`}
                          aria-expanded={profilesSelected}
                          aria-controls={profilesSelected ? 'profile-assignment' : undefined}
                          disabled={busy !== null}
                          onClick={() => chooseEditor(user, 'profiles')}
                        >Atribuir perfis</ActionButton>}
                        {mayAssignCoordinator && activeMemberships.length > 0 && (
                          <ActionButton
                            className="secondary"
                            type="button"
                            aria-label={`Atribuir cargo a ${user.name} (${user.username})`}
                            aria-expanded={accessKind === 'coordination'}
                            disabled={busy !== null}
                            onClick={() => chooseEditor(user, 'coordination')}
                          >Atribuir cargo</ActionButton>
                        )}
                        {mayAssignAdmin && user.parishRole && user.parishRole !== 'SUPERUSER' && (
                          <ActionButton
                            className="secondary"
                            type="button"
                            aria-label={`Alterar perfil paroquial de ${user.name} (${user.username})`}
                            aria-expanded={accessKind === 'parish-role'}
                            disabled={busy !== null}
                            onClick={() => chooseEditor(user, 'parish-role')}
                          >Alterar perfil paroquial</ActionButton>
                        )}
                        <ActionButton
                          className="secondary"
                          type="button"
                          aria-label={`Redefinir senha de ${user.name} (${user.username})`}
                          aria-expanded={passwordSelected}
                          aria-controls={passwordSelected ? 'reset-form' : undefined}
                          disabled={busy !== null}
                          onClick={() => chooseEditor(user, 'password')}
                        >Redefinir senha</ActionButton>
                        {canDelete(user) && (
                          <ActionButton className="secondary danger-text" type="button" disabled={busy !== null}
                            aria-label={`Apagar usuário ${user.username}`}
                            onClick={(event) => {
                              deleteTrigger.current = event.currentTarget
                              setError(null)
                              setNotice(null)
                              setDeleting(user)
                            }}>Apagar usuário</ActionButton>
                        )}
                      </div>
                      {passwordSelected && (
                        <form id="reset-form" className="inline-editor" onSubmit={(event) => void submit(event, user)} aria-labelledby="reset-title">
                          <h3 id="reset-title">Nova senha para {user.username}</h3>
                          <p className="field-hint">
                            {user.id === actor.id
                              ? 'Ao redefinir sua senha, você precisará entrar novamente.'
                              : 'As sessões abertas dessa conta serão encerradas.'}
                          </p>
                          <fieldset disabled={busy !== null}>
                            <PasswordFields prefix="reset" label="Nova senha" />
                            {error?.location === 'reset' && <p className="feedback" role="alert">{error.message}</p>}
                            <ActionButton className="primary" type="submit">{busy === 'reset' ? 'Redefinindo…' : 'Salvar nova senha'}</ActionButton>
                            <ActionButton className="secondary" type="button" onClick={closeEditor}>Cancelar</ActionButton>
                          </fieldset>
                        </form>
                      )}
                      {accessKind && (
                        <form
                          className="inline-editor"
                          aria-labelledby="user-access-title"
                          onSubmit={(event) => void submitAccess(event, user, accessKind)}
                        >
                          <h3 id="user-access-title" ref={accessHeading} tabIndex={-1}>
                            {accessKind === 'coordination' ? `Cargo de ${user.username} na organização` : `Perfil paroquial de ${user.username}`}
                          </h3>
                          <fieldset disabled={busy !== null}>
                            {accessKind === 'coordination' ? (
                              <>
                                <div className="field">
                                  <label htmlFor="membership-organization">Organização com vínculo ativo</label>
                                  <PortalSelect id="membership-organization" name="membershipId" value={accessMembershipId}
                                    onChange={(event) => setAccessMembershipId(event.target.value)} required>
                                    <option value="" disabled>Selecione uma organização</option>
                                    {activeMemberships.map(({ id, organization, role }) => (
                                      <option key={id} value={id}>{organization.name} · {organizationType(organization.type)}
                                        {role ? ` · ${membershipRoleLabel(role, organization.type)}` : ''}</option>
                                    ))}
                                  </PortalSelect>
                                </div>
                                <div className="field">
                                  <label htmlFor="membership-role">Cargo na organização</label>
                                  <PortalSelect key={accessMembershipId} id="membership-role" name="role" defaultValue="" required disabled={!accessMembershipId}>
                                    <option value="" disabled>Selecione um cargo</option>
                                    <option value="MEMBER">Integrante</option>
                                    {activeMemberships.filter(({ id }) => id === accessMembershipId).map(({ id, organization }) => {
                                      const role = organizationLeadership(organization.type)
                                      return <option key={id} value={role}>{participationLabel(role)}</option>
                                    })}
                                  </PortalSelect>
                                </div>
                              </>
                            ) : (
                              <div className="field">
                                <label htmlFor="parish-role">Perfil paroquial</label>
                                <PortalSelect id="parish-role" name="parishRole" defaultValue={user.parishRole} required>
                                  <option value="USER">Usuário comum</option>
                                  <option value="ADMIN">Administrador (secretaria)</option>
                                </PortalSelect>
                              </div>
                            )}
                            {error?.location === 'access' && <p className="feedback" role="alert">{error.message}</p>}
                            <ActionButton className="primary" type="submit">{busy === 'access' ? 'Salvando…' : 'Salvar atribuição'}</ActionButton>
                            <ActionButton className="secondary" type="button" onClick={closeEditor}>Cancelar</ActionButton>
                          </fieldset>
                        </form>
                      )}
                      {profilesSelected && (
                        <form
                          id="profile-assignment"
                          className="inline-editor"
                          onSubmit={(event) => void submitProfiles(event, user)}
                          aria-labelledby="profile-assignment-title"
                        >
                          <h3 id="profile-assignment-title" ref={profileHeading} tabIndex={-1}>Perfis de {user.username}</h3>
                          {choices.status === 'loading' && <p className="field-hint" role="status">Carregando perfis…</p>}
                          {choices.status === 'failed' && (
                            <>
                              <p className="feedback" role="alert">Não foi possível carregar os perfis.</p>
                              <ActionButton className="secondary" type="button" onClick={reloadChoices}>Tentar novamente</ActionButton>
                            </>
                          )}
                          {choices.status === 'ready' && (
                            <fieldset disabled={busy !== null}>
                              <ProfileOptions profiles={choices.profiles} assigned={assignedProfiles} />
                              {error?.location === 'profiles' && (
                                <>
                                  <p className="feedback" role="alert">{error.message}</p>
                                  <ActionButton className="secondary" type="button" onClick={reloadChoices}>Atualizar lista de perfis</ActionButton>
                                </>
                              )}
                              <ActionButton
                                className="primary"
                                type="submit"
                                disabled={selectableProfiles(choices.profiles, assignedProfiles).length === 0}
                              >
                                {busy === 'profiles' ? 'Salvando…' : 'Salvar perfis'}
                              </ActionButton>
                            </fieldset>
                          )}
                          <ActionButton className="secondary" type="button" onClick={closeEditor} disabled={busy !== null}>Cancelar</ActionButton>
                        </form>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </div>
      )}
      {deleting && (
        <DeleteUserDialog user={deleting} onCancel={() => {
          setDeleting(null)
          queueMicrotask(() => deleteTrigger.current?.focus())
        }} onDelete={(username, password, signal) => confirmDelete(deleting, username, password, signal)} />
      )}
    </>
  )
}
