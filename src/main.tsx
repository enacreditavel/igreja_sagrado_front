import { ActionButton, PortalInput, portalTheme } from './portalTheme'
import { StyledEngineProvider, ThemeProvider } from '@mui/material/styles'
import { StrictMode, useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { ApiError, getCurrentUser, hasCapability, login } from './auth'
import type { CurrentUser, VerificationAttempt } from './auth'
import { LoginVerification } from './LoginVerification'
import { MembershipList } from './OrganizationFields'
import { OrganizationsPage } from './OrganizationsPage'
import { ProfilesPage } from './ProfilesPage'
import { RegistrationPage } from './RegistrationPage'
import { RequestsPage } from './RequestsPage'
import { UsersPage } from './UsersPage'
import { participationLabel, requestsPath } from './participation'
import { profileAdminPath } from './profiles'
import { registrationPath } from './registration'
import { canManageOrganizations, organizationAdminPath } from './organizations'
import { userAdminPath } from './users'
import { CalendarPage } from './calendar/CalendarPage'
import { calendarPath, calendarUrl } from './calendar/types'
import { LiturgyPage } from './liturgy/LiturgyPage'
import { homePath } from './liturgy/liturgy'
import type { CalendarFilter } from './calendar/types'
import { linksPath, notificationsPath, PortalLink, PortalNavigation, profilePath } from './PortalNavigation'
import { PortalProfile } from './PortalProfile'
import { NotificationCenter } from './NotificationCenter'
import { profileManagementPath, RequestLink, requestLinkPath } from './PersonalProfile'
import { ChangeOwnPassword, ownPasswordPath, ProfileManagement } from './ManageProfile'
import type { ContactReceipts } from './ManageProfile'
import type { Membership } from './participation'
import './styles.css'

const tokenKey = 'igreja.session'
const connectionError = 'Não foi possível conectar ao sistema. Tente novamente em instantes.'
const sessionPath = '/sessao'
const devLogoutMarker = '#sessao-encerrada'

function locationRoute() { return window.location.pathname + window.location.search }

function getPage(route: string) {
  const path = route.split('?')[0].replace(/\/$/, '')
  if (path === userAdminPath) return 'users'
  if (path === profileAdminPath) return 'profiles'
  if (path === requestsPath) return 'requests'
  if (path === registrationPath) return 'registration'
  if (path === organizationAdminPath) return 'organizations'
  if (!path) return 'home'
  if (path === calendarPath) return 'calendar'
  if (path === linksPath) return 'links'
  if (path === profileManagementPath) return 'personal'
  if (path === ownPasswordPath) return 'own-password'
  if (path === requestLinkPath) return 'request-link'
  if (path === notificationsPath) return 'notifications'
  return path === sessionPath ? 'session' : 'profile'
}

function tabFor(page: ReturnType<typeof getPage>) {
  return page === 'home' || page === 'calendar' ? page : 'profile'
}

type SessionCheck =
  | { status: 'checking' }
  | { status: 'failed' }
  | { status: 'verified'; user: CurrentUser }

function getSessionToken() {
  if (import.meta.env.DEV && [profilePath, '/'].includes(window.location.pathname) && window.location.hash === devLogoutMarker) {
    saveSessionToken(null)
    window.history.replaceState(null, '', profilePath)
    return null
  }
  try {
    return sessionStorage.getItem(tokenKey)
  } catch {
    return null
  }
}

function saveSessionToken(token: string | null) {
  try {
    if (token) {
      sessionStorage.setItem(tokenKey, token)
    } else {
      sessionStorage.removeItem(tokenKey)
    }
  } catch {
    // The sign-in still works in browsers that block tab storage.
  }
}

function LoginForm({ notice, sessionRoute, onSignIn, onRegister }: {
  notice: string
  sessionRoute: boolean
  onSignIn: (token: string) => void
  onRegister: () => void
}) {
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [verification, setVerification] = useState<VerificationAttempt | null>(null)
  const submitLock = useRef(false)
  const loginRequest = useRef<AbortController | null>(null)
  const restoreFocus = useRef(false)

  useEffect(() => () => loginRequest.current?.abort(), [])
  useEffect(() => {
    if (!verification && restoreFocus.current) {
      document.getElementById('username')?.focus()
      restoreFocus.current = false
    }
  }, [verification])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitLock.current) return

    const form = new FormData(event.currentTarget)
    const username = String(form.get('username') ?? '')
    const password = String(form.get('password') ?? '')

    if (!username.trim() || !password.trim()) {
      setError('Preencha o usuário e a senha.')
      return
    }

    if (new TextEncoder().encode(password).length > 72) {
      setError('A senha informada excede o limite aceito. Confira a senha e tente novamente.')
      return
    }

    submitLock.current = true
    setSubmitting(true)
    setError('')

    const controller = new AbortController()
    loginRequest.current = controller
    try {
      const result = await login(username, password, controller.signal)
      if (controller.signal.aborted) return
      if ('token' in result) onSignIn(result.token)
      else setVerification(result)
    } catch (failure) {
      if (controller.signal.aborted) return
      if (failure instanceof ApiError && failure.status === 401) {
        setError('Usuário ou senha incorretos. Confira os dados e tente novamente.')
      } else if (failure instanceof ApiError && failure.status === 400) {
        setError('Confira o usuário e a senha e tente novamente.')
      } else if (failure instanceof ApiError && failure.status === 409) {
        setError('Esta conta não tem um canal de confirmação disponível. Procure a secretaria.')
      } else if (failure instanceof ApiError && failure.status === 429) {
        setError('Limite de tentativas atingido. Aguarde antes de entrar novamente.')
      } else {
        setError(connectionError)
      }
    } finally {
      submitLock.current = false
      loginRequest.current = null
      if (!controller.signal.aborted) setSubmitting(false)
    }
  }

  if (verification) return <LoginVerification attempt={verification} onSignIn={onSignIn} onCancel={() => {
    restoreFocus.current = true
    setVerification(null)
  }} />

  return (
    <>
      <h1 id="page-title">{sessionRoute ? 'Verificação de sessão' : 'Entrar no sistema'}</h1>
      {sessionRoute && (
        <p className="description">Entre com seu usuário e senha para consultar sua sessão e suas permissões.</p>
      )}
      <form onSubmit={handleSubmit} aria-labelledby="page-title">
        <div className="field">
          <label htmlFor="username">Usuário</label>
          <PortalInput
            id="username"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="Digite seu usuário"
            maxLength={255}
            readOnly={submitting}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="password">Senha</label>
          <div className="password-field">
            <PortalInput
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Digite sua senha"
              readOnly={submitting}
              required
            />
            <ActionButton className="password-toggle" type="button" onClick={() => setShowPassword(!showPassword)}>
              {showPassword ? 'Ocultar' : 'Mostrar'}<span className="sr-only"> senha</span>
            </ActionButton>
          </div>
        </div>
        {error && <p className="feedback" role="alert">{error}</p>}
        {!error && !submitting && notice && <p className="feedback" role="status">{notice}</p>}
        <ActionButton className="primary" type="submit" disabled={submitting}>
          {submitting ? 'Entrando…' : 'Entrar'}
          {!submitting && <span className="arrow" aria-hidden="true">→</span>}
        </ActionButton>
        <span className="sr-only" role="status">{submitting ? 'Verificando suas credenciais.' : ''}</span>
      </form>
      <ActionButton className="secondary" type="button" onClick={onRegister} disabled={submitting}>Criar conta</ActionButton>
    </>
  )
}

function SessionPage({ check, onRetry, onSignOut, onManageUsers, onManageProfiles, onRequests, onOrganizations }: {
  check: SessionCheck
  onRetry: () => void
  onSignOut: () => void
  onManageUsers: () => void
  onManageProfiles: () => void
  onRequests: () => void
  onOrganizations: () => void
}) {
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    heading.current?.focus()
  }, [])

  return (
    <>
      <h1 id="page-title" ref={heading} tabIndex={-1}>Verificação de sessão</h1>
      <div className="session-result">
        <p className="description" role="status">
          {check.status === 'checking' && 'Verificando sua sessão…'}
          {check.status === 'verified' && 'Sessão confirmada pela API.'}
        </p>
        {check.status === 'failed' && <p className="feedback" role="alert">{connectionError}</p>}
        {check.status === 'verified' && (
          <dl className="session-details">
            <dt>Usuário</dt>
            <dd>{check.user.username}</dd>
            <dt>ID do usuário</dt>
            <dd>{check.user.id}</dd>
            {check.user.parishRole && (
              <>
                <dt>Perfil paroquial</dt>
                <dd>{participationLabel(check.user.parishRole)}</dd>
                <dt>Vínculos com organizações</dt>
                <dd><MembershipList memberships={check.user.memberships ?? []} /></dd>
              </>
            )}
            <dt>Permissões</dt>
            <dd>
              {check.user.authorities.length > 0 ? (
                <ul className="permissions">
                  {check.user.authorities.map((authority) => (
                    <li key={authority}>{authority}</li>
                  ))}
                </ul>
              ) : 'Nenhuma permissão informada.'}
            </dd>
          </dl>
        )}
      </div>
      <ActionButton className="primary" type="button" onClick={onRetry} disabled={check.status === 'checking'}>
        Testar novamente
      </ActionButton>
      {check.status === 'verified' && hasCapability(check.user, 'MANAGE_USERS') && (
        <ActionButton className="secondary" type="button" onClick={onManageUsers}>Gerenciar usuários</ActionButton>
      )}
      {check.status === 'verified' && hasCapability(check.user, 'MANAGE_PROFILES') && !hasCapability(check.user, 'MANAGE_USERS') && (
        <ActionButton className="secondary" type="button" onClick={onManageProfiles}>Gerenciar perfis</ActionButton>
      )}
      {check.status === 'verified' && check.user.parishRole && (
        <ActionButton className="secondary" type="button" onClick={onRequests}>Solicitações e notificações</ActionButton>
      )}
      {check.status === 'verified' && canManageOrganizations(check.user) && (
        <ActionButton className="secondary" type="button" onClick={onOrganizations}>Gerenciar organizações</ActionButton>
      )}
      <ActionButton className="secondary" type="button" onClick={onSignOut}>Sair da conta</ActionButton>
    </>
  )
}

function App() {
  const [token, setToken] = useState(getSessionToken)
  const [route, setRoute] = useState(locationRoute)
  const page = getPage(route)
  const tab = tabFor(page)
  const tabRoutes = useRef({ profile: profilePath, calendar: calendarPath, home: homePath })
  const query = new URL(route, window.location.origin).searchParams
  const calendarEvent = query.get('evento')
  const requestedFilter = query.get('filtro')
  const filter: CalendarFilter = requestedFilter === 'vou-servir' || requestedFilter === 'convites-pendentes' ? requestedFilter : 'todos'
  const [check, setCheck] = useState<SessionCheck>({ status: 'checking' })
  const [contactReceipts, setContactReceipts] = useState<ContactReceipts>({})
  const [notice, setNotice] = useState('')
  const [attempt, setAttempt] = useState(0)
  const focusLogin = useRef(false)
  const restrictedHeading = useRef<HTMLHeadingElement>(null)
  const sectionTitle = page === 'profiles' ? 'Gerenciar perfis'
    : page === 'users' ? 'Gerenciar usuários'
    : page === 'requests' ? 'Solicitações'
    : page === 'organizations' ? 'Gerenciar organizações'
    : ''
  const displayingSection = Boolean(sectionTitle && token && check.status === 'verified')
  const registering = page === 'registration' && !token

  const endSession = useCallback((message: string) => {
    focusLogin.current = true
    saveSessionToken(null)
    setToken(null)
    setContactReceipts({})
    setNotice(message)
  }, [])

  useEffect(() => {
    const syncPage = () => {
      const next = locationRoute()
      setRoute(next)
      if (getPage(next) === 'session') {
        setCheck({ status: 'checking' })
        setAttempt((current) => current + 1)
      }
    }
    window.addEventListener('popstate', syncPage)
    return () => window.removeEventListener('popstate', syncPage)
  }, [])

  useEffect(() => {
    if (!token) return

    const controller = new AbortController()
    getCurrentUser(token, controller.signal)
      .then((profile) => {
        if (controller.signal.aborted) return
        setCheck({ status: 'verified', user: profile })
      })
      .catch((failure) => {
        if (controller.signal.aborted) return

        if (failure instanceof ApiError && [401, 403].includes(failure.status)) {
          endSession('Sua sessão não é mais válida. Entre novamente para continuar.')
        } else {
          setCheck({ status: 'failed' })
        }
      })

    return () => controller.abort()
  }, [token, attempt, endSession])

  useEffect(() => {
    if (!token || page !== 'links') return
    const controller = new AbortController()
    getCurrentUser(token, controller.signal).then((profile) => {
      if (!controller.signal.aborted) setCheck({ status: 'verified', user: profile })
    }).catch((failure) => {
      if (!controller.signal.aborted && failure instanceof ApiError && failure.status === 401) endSession('Entre novamente para consultar seus vínculos.')
    })
    return () => controller.abort()
  }, [token, page, endSession])

  useEffect(() => {
    const pageTitle = page === 'home' ? 'Liturgia Diária' : page === 'calendar' ? 'Calendário' : registering ? 'Criar conta' : displayingSection ? sectionTitle
      : page === 'notifications' && token ? 'Notificações' : page === 'session' ? 'Verificação de sessão' : token ? 'Perfil' : 'Entrar'
    document.title = `${pageTitle} | Área Pastoral Sagrado Coração de Jesus`
    restrictedHeading.current?.focus()

    if (!token && focusLogin.current) {
      const username = document.getElementById('username')
      if (username) { username.focus(); focusLogin.current = false }
    }
  }, [token, page, displayingSection, sectionTitle, registering])

  function startSession(newToken: string) {
    if (page === 'profile') {
      const target = query.get('voltar')
      navigate(target?.startsWith(calendarPath + '?') ? target : profilePath, true)
      tabRoutes.current.profile = profilePath
    }
    saveSessionToken(newToken)
    setCheck({ status: 'checking' })
    setNotice('')
    setToken(newToken)
  }

  const navigate = useCallback((path: string, replace = false) => {
    const previous = locationRoute()
    if (path === previous) return
    tabRoutes.current[tabFor(getPage(previous))] = previous
    if (replace) window.history.replaceState(null, '', path)
    else window.history.pushState(null, '', path)
    setRoute(locationRoute())
    if (path === sessionPath) {
      setCheck({ status: 'checking' })
      setAttempt((current) => current + 1)
    }
  }, [])

  function retrySession() {
    setCheck({ status: 'checking' })
    setAttempt((current) => current + 1)
  }

  function returnToLogin(message: string) {
    endSession(message)
    navigate(profilePath, true)
  }

  function signOut() {
    if (import.meta.env.DEV && window.location.hostname === 'localhost') {
      endSession('')
      window.location.replace(`http://127.0.0.1:5173${profilePath}${devLogoutMarker}`)
      return
    }
    returnToLogin('')
    tabRoutes.current = { profile: profilePath, calendar: calendarPath, home: homePath }
  }

  function addMembership(membership: Membership) {
    setCheck((current) => current.status === 'verified' ? { ...current, user: {
      ...current.user, memberships: [...(current.user.memberships ?? []).filter((item) => item.id !== membership.id), membership],
    } } : current)
  }

  function renderSection(sessionToken: string, user: CurrentUser) {
    if (page === 'requests') {
      return <RequestsPage token={sessionToken} focusedId={query.get('pedido')} onBack={() => navigate(profilePath)} onSessionEnd={endSession} />
    }
    if (page === 'organizations' && canManageOrganizations(user)) {
      return <OrganizationsPage token={sessionToken} onBack={() => navigate(profilePath)} onSessionEnd={endSession} />
    }
    if (page === 'profiles' && hasCapability(user, 'MANAGE_PROFILES')) {
      const mayManageUsers = hasCapability(user, 'MANAGE_USERS')
      return <ProfilesPage token={sessionToken} backLabel={mayManageUsers ? 'Voltar para usuários' : 'Voltar para o perfil'}
        onBack={() => navigate(mayManageUsers ? userAdminPath : profilePath)} onSessionEnd={endSession} />
    }
    if (page === 'users' && hasCapability(user, 'MANAGE_USERS')) {
      return <UsersPage token={sessionToken} actor={user} onBack={() => navigate(profilePath)}
        onManageProfiles={() => navigate(profileAdminPath)} onSessionEnd={endSession} />
    }
    return (
      <>
        <h1 id="page-title" ref={restrictedHeading} tabIndex={-1}>{sectionTitle}</h1>
        <p className="description" role="alert">Sua conta não tem acesso a esta área administrativa.</p>
        <ActionButton className="secondary" type="button" onClick={() => navigate(profilePath)}>Voltar para o perfil</ActionButton>
      </>
    )
  }

  return (
    <>
    <main className={`portal-layout layout ${page === 'calendar' ? 'management-layout calendar-layout'
      : displayingSection ? 'management-layout' : registering ? 'registration-layout' : ''}`}>
      <section className="access" aria-labelledby="page-title">
        <header className="brand">
          <img className="brand-mark" src="/brasao-area-pastoral.jpg" alt="" width={56} height={56} />
          <span className="brand-name">
            <span className="brand-category">Área Pastoral</span>
            Sagrado Coração de Jesus
          </span>
          {token && <NotificationCenter token={token} navigate={navigate} onSessionEnd={endSession}
            route={route} initialOpen={page === 'notifications'} />}
        </header>
        <div className="content">
          {page === 'home' ? (
            <LiturgyPage requestedDate={query.get('data')} navigate={navigate} />
          ) : page === 'calendar' ? (
            token && check.status === 'checking' ? <>
              <h1 id="page-title">Calendário</h1>
              <p className="description" role="status">Verificando sua sessão…</p>
            </> : <>
            {token && check.status === 'failed' && <p className="feedback" role="alert">{connectionError}</p>}
            <CalendarPage key={token && check.status === 'verified' ? 'internal' : 'public'}
              token={check.status === 'verified' ? token : null}
              user={token && check.status === 'verified' ? check.user : null}
              eventId={calendarEvent} filter={filter}
              onEvent={(id, replace) => navigate(calendarUrl(filter, id ?? undefined), replace)}
              onFilter={(value) => navigate(calendarUrl(value))}
              onBack={() => navigate(!token && calendarEvent ? `${profilePath}?voltar=${encodeURIComponent(calendarUrl(filter, calendarEvent))}` : profilePath)}
              onSessionEnd={endSession} />
            </>
          ) : sectionTitle && token && check.status === 'verified' ? (
            renderSection(token, check.user)
          ) : token && check.status === 'verified' && page === 'personal' ? (
            <ProfileManagement token={token} navigate={navigate} onSessionEnd={endSession}
              receipts={contactReceipts} setReceipts={setContactReceipts} />
          ) : token && check.status === 'verified' && page === 'own-password' ? (
            <ChangeOwnPassword token={token} navigate={navigate} onSessionEnd={endSession}
              onChanged={() => returnToLogin('Senha atualizada. Entre novamente com a nova senha.')} />
          ) : token && check.status === 'verified' && page === 'request-link' ? (
            <RequestLink token={token} navigate={navigate} user={check.user} onRequested={addMembership} onSessionEnd={endSession} />
          ) : token && check.status === 'verified' && page !== 'session' ? (
            <PortalProfile user={check.user} showingLinks={page === 'links'} navigate={navigate} onSignOut={signOut} />
          ) : token ? (
            <SessionPage
              check={check}
              onRetry={retrySession}
              onSignOut={signOut}
              onManageUsers={() => navigate(userAdminPath)}
              onManageProfiles={() => navigate(profileAdminPath)}
              onRequests={() => navigate(requestsPath)}
              onOrganizations={() => navigate(organizationAdminPath)}
            />
          ) : registering ? (
            <RegistrationPage onExit={() => returnToLogin('')}
              onCreated={(optionalDetails) => returnToLogin(optionalDetails
                ? 'Conta criada. Entre com seu usuário e senha.'
                : 'Conta criada. Entre com seu usuário e senha para confirmar o primeiro acesso.')} />
          ) : (
            <LoginForm notice={notice} sessionRoute={page === 'session'} onSignIn={startSession}
              onRegister={() => navigate(registrationPath)} />
          )}
          {page === 'session' && <PortalLink className="calendar-link" to={calendarPath} navigate={navigate}>Abrir calendário</PortalLink>}
        </div>
      </section>
    </main>
    <PortalNavigation active={tab} navigate={navigate} destinations={tabRoutes.current} />
    </>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StyledEngineProvider injectFirst><ThemeProvider theme={portalTheme}><App /></ThemeProvider></StyledEngineProvider>
  </StrictMode>,
)
