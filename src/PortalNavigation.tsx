import type { MouseEvent, ReactNode } from 'react'
import { calendarPath } from './calendar/types'
import PersonRounded from '@mui/icons-material/PersonRounded'
import CalendarMonthRounded from '@mui/icons-material/CalendarMonthRounded'
import HomeRounded from '@mui/icons-material/HomeRounded'
import PaymentsRounded from '@mui/icons-material/PaymentsRounded'
import MoreHorizRounded from '@mui/icons-material/MoreHorizRounded'
import NotificationsRounded from '@mui/icons-material/NotificationsRounded'

export const profilePath = '/perfil'
export const linksPath = '/perfil/vinculos'
export const notificationsPath = '/notificacoes'
export type Navigate = (path: string, replace?: boolean) => void

export function PortalLink({ to, navigate, className, current, label, children }: {
  to: string
  navigate: Navigate
  className?: string
  current?: boolean
  label?: string
  children: ReactNode
}) {
  function follow(event: MouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    navigate(to)
  }
  return <a href={to} className={className} aria-label={label} aria-current={current ? 'page' : undefined} onClick={follow}>{children}</a>
}

const icons = { profile: PersonRounded, calendar: CalendarMonthRounded, home: HomeRounded,
  tithe: PaymentsRounded, more: MoreHorizRounded, bell: NotificationsRounded }

export function PortalIcon({ name }: { name: keyof typeof icons }) {
  const Icon = icons[name]
  return <Icon />
}

export function PortalNavigation({ active, navigate, destinations }: {
  active: 'profile' | 'calendar'; navigate: Navigate; destinations: Record<'profile' | 'calendar', string>
}) {
  return <nav className="portal-nav" aria-label="Navegação principal">
    <div className="portal-nav-items">
      <PortalLink to={active === 'profile' ? profilePath : destinations.profile} navigate={navigate} current={active === 'profile'}>
        <PortalIcon name="profile" />Perfil
      </PortalLink>
      <PortalLink to={active === 'calendar' ? calendarPath : destinations.calendar} navigate={navigate} current={active === 'calendar'}>
        <PortalIcon name="calendar" />Calendário
      </PortalLink>
      <span className="portal-nav-center" aria-disabled="true"><PortalIcon name="home" />Início<span className="sr-only"> (em breve)</span></span>
      <span aria-disabled="true"><PortalIcon name="tithe" />Dízimo<span className="sr-only"> (em breve)</span></span>
      <span aria-disabled="true"><PortalIcon name="more" />Mais<span className="sr-only"> (em breve)</span></span>
    </div>
  </nav>
}
