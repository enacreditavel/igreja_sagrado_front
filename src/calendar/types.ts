export const calendarPath = '/calendario'
export type CalendarFilter = 'todos' | 'vou-servir' | 'convites-pendentes'

export function calendarUrl(filter: CalendarFilter = 'todos', eventId?: string) {
  const params = new URLSearchParams()
  if (filter !== 'todos') params.set('filtro', filter)
  if (eventId) params.set('evento', eventId)
  return params.size ? `${calendarPath}?${params}` : calendarPath
}

export const eventTypes = { MASS: 'Missa', ADORATION: 'Adoração', FORMATION: 'Formação', OTHER: 'Outro' } as const
export type EventType = keyof typeof eventTypes
export const teams = { LITURGY: 'Liturgia', MUSIC: 'Música', EUCHARIST: 'Eucaristia' } as const
export type Team = keyof typeof teams

export type EventDraft = {
  name: string
  type: EventType
  startsAt: string
  endsAt: string
  location: string
  usesChurchBuilding: boolean
  visibility: 'PUBLIC' | 'PRIVATE'
  organizationId?: string
  requiredTeams: Team[]
  responseDeadline?: string
  leaderUserId?: string
  guestName?: string
  transport?: { driver: string; departureAt: string; returnAt: string }
  recurrence?: { until: string }
}

export type Person = { id: string; name: string }
export type CalendarOrganization = Person & { type: string }

export const zone = 'America/Maceio'
const dateTime = new Intl.DateTimeFormat('pt-BR', { timeZone: zone, dateStyle: 'medium', timeStyle: 'short' })
const day = new Intl.DateTimeFormat('sv-SE', { timeZone: zone, dateStyle: 'short' })
const clock = new Intl.DateTimeFormat('pt-BR', { timeZone: zone, timeStyle: 'short' })

export function dayKey(value: Date | string) { return day.format(new Date(value)) }
export function formatDateTime(value: string) { return dateTime.format(new Date(value)) }
export function formatTime(value: string) { return clock.format(new Date(value)) }
export function localInput(value: string) { return `${dayKey(value)}T${formatTime(value)}` }
export function parishInstant(value: string) { return new Date(value + '-03:00').toISOString() }

export function monthAt(value: string, offset = 0) {
  const [year, month] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1 + offset, 1))
  return date.toISOString().slice(0, 10)
}
