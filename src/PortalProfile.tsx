import { ActionButton, BackIcon } from './portalTheme'
import { hasCapability } from './auth'
import type { CurrentUser } from './auth'
import { MembershipList } from './OrganizationFields'
import { canManageOrganizations, organizationAdminPath } from './organizations'
import { requestsPath } from './participation'
import { profileAdminPath } from './profiles'
import { userAdminPath } from './users'
import { calendarUrl } from './calendar/types'
import { linksPath, PortalLink, profilePath } from './PortalNavigation'
import { profileManagementPath, requestLinkPath } from './PersonalProfile'
import type { Navigate } from './PortalNavigation'

export function PortalProfile({ user, showingLinks, navigate, onSignOut }: {
  user: CurrentUser
  showingLinks: boolean
  navigate: Navigate
  onSignOut: () => void
}) {
  if (showingLinks) return <>
    <PortalLink className="portal-back" to={profilePath} navigate={navigate} label="Voltar para o perfil"><BackIcon /></PortalLink>
    <h1 id="page-title">Meus vínculos</h1>
    <div className="portal-profile-links"><MembershipList memberships={user.memberships ?? []} /></div>
    <PortalLink className="portal-row" to={requestLinkPath} navigate={navigate}>Solicitar vínculo<span aria-hidden="true">›</span></PortalLink>
  </>

  const adminLinks = [
    { allowed: hasCapability(user, 'MANAGE_USERS'), to: userAdminPath, label: 'Gerenciar usuários' },
    { allowed: hasCapability(user, 'MANAGE_PROFILES'), to: profileAdminPath, label: 'Gerenciar perfis' },
    { allowed: canManageOrganizations(user), to: organizationAdminPath, label: 'Gerenciar organizações' },
  ].filter((item) => item.allowed)

  return <>
    <h1 id="page-title">Meu perfil</h1>
    <div className="portal-profile-links">
      <PortalLink className="portal-row" to={profileManagementPath} navigate={navigate}>Gerenciar perfil<span aria-hidden="true">›</span></PortalLink>
      <PortalLink className="portal-row" to={linksPath} navigate={navigate}>Meus vínculos<span aria-hidden="true">›</span></PortalLink>
      <PortalLink className="portal-row" to={requestsPath} navigate={navigate}>Solicitações<span aria-hidden="true">›</span></PortalLink>
      <PortalLink className="portal-row" to={calendarUrl('vou-servir')} navigate={navigate}>Minhas escalas<span aria-hidden="true">›</span></PortalLink>
    </div>
    {adminLinks.length > 0 && <section className="portal-profile-links" aria-labelledby="portal-admin">
      <h2 id="portal-admin">Administração</h2>
      {adminLinks.map(({ to, label }) => <PortalLink key={to} className="portal-row" to={to} navigate={navigate}>{label}<span aria-hidden="true">›</span></PortalLink>)}
    </section>}
    <ActionButton className="secondary" type="button" onClick={onSignOut}>Sair da conta</ActionButton>
  </>
}
