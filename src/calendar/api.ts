import { ApiError } from '../auth'
import type { CalendarFilter, EventDraft, EventType, Person, Team } from './types'

export type PublicEvent = { id: string; name: string; location: string; startsAt: string; endsAt: string; hostName?: string }
export type Warning = { code?: string; massInvolved?: boolean; name?: string; startsAt?: string; endsAt?: string }
export type EventStatus = 'PENDING' | 'APPROVED' | 'CANCELLED'
export type ResponseStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED'
export type Assignment = { userId: string; role: string; name?: string; userName?: string; response?: ResponseStatus }
export type EventTeam = {
  area: Team
  status: 'PENDING' | 'ASSIGNED' | 'CONFIRMED'
  organizationId?: string
  assignments?: Assignment[]
  capabilities?: { canAssign?: boolean; canDelegate?: boolean; canConfirm?: boolean; canRespond?: boolean }
}
export type EventView = PublicEvent & {
  seriesId?: string
  type?: EventType
  status: EventStatus
  visibility?: EventDraft['visibility']
  organizationId?: string
  churchBuilding?: boolean
  responseDeadline?: string | null
  requiredAreas?: Team[]
  creatorId?: string
  teams: EventTeam[]
  attendance?: ResponseStatus | null
  capabilities?: {
    canEdit?: boolean
    canCancel?: boolean
    canApprove?: boolean
    canViewHistory?: boolean
    canViewStatus?: boolean
    canRespondAttendance?: boolean
  }
  warnings?: Warning[]
  host?: { userId?: string; guestName?: string }
  transport?: EventDraft['transport']
}

export type Entry = {
  id?: string; type?: string; action?: string; message?: string; eventName?: string | null; eventId?: string
  actorName?: string; createdAt?: string; at?: string; changes?: string; responseDeadline?: string | null
}
export type Scope = 'OCCURRENCE' | 'SERIES'

export class CalendarError extends ApiError {
  constructor(status: number, readonly code?: string, readonly conflicts?: Warning[]) { super(status) }
}

export async function calendarRequest<T>(path: string, token: string | null, signal: AbortSignal,
  method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch('/api/v1/calendar' + path, {
    method, signal, cache: 'no-store',
    headers: {
      Accept: 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) {
    const details = await response.json().catch(() => null)
    throw new CalendarError(response.status, details?.code, details?.conflicts)
  }
  return response.status === 204 ? undefined as T : response.json()
}

const participationFilters = { todos: 'ALL', 'vou-servir': 'SERVING', 'convites-pendentes': 'PENDING_INVITATIONS' }

export function eventList(token: string | null, range: string, signal: AbortSignal, filter: CalendarFilter) {
  const query = new URLSearchParams(range)
  if (token && filter !== 'todos') query.set('participation', participationFilters[filter])
  return calendarRequest<(PublicEvent | EventView)[]>(`${token ? '' : '/public'}/events?${query}`, token, signal)
}

export function eventPath(id: string) { return '/events/' + encodeURIComponent(id) }

export function editableEvent(id: string, token: string, signal: AbortSignal) {
  return calendarRequest<EventView>(eventPath(id) + '/edit', token, signal)
}

export function teamDirectory(id: string, area: Team, token: string, signal: AbortSignal, query: string) {
  return calendarRequest<Person[]>(`${eventPath(id)}/teams/${area}/directory?q=${encodeURIComponent(query)}`, token, signal)
}

export function saveEvent(draft: EventDraft, token: string, signal: AbortSignal, event?: EventView, scope?: Scope) {
  const { usesChurchBuilding, requiredTeams, leaderUserId, guestName, ...details } = draft
  const body = {
    ...details, churchBuilding: usesChurchBuilding, requiredAreas: requiredTeams,
    host: leaderUserId || guestName ? { userId: leaderUserId, guestName } : null,
  }
  return event ? calendarRequest<EventView[]>(`${eventPath(event.id)}?scope=${scope ?? 'OCCURRENCE'}`, token, signal, 'PUT', body)
    : calendarRequest<EventView[]>('/events', token, signal, 'POST', body)
}

export function directory(token: string, signal: AbortSignal, query = '') {
  return calendarRequest<Person[]>('/directory?q=' + encodeURIComponent(query), token, signal)
}

