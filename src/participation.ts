import { ApiError, getCurrentUser, request } from './auth'
import type { CurrentUser } from './auth'

export const requestsPath = '/solicitacoes'

export type Organization = {
  id: string
  name: string
  type: string
}

export type Membership = {
  id: string
  userId: string
  username: string
  organization: Organization
  status: 'PENDING' | 'APPROVED'
  role: 'MEMBER' | 'COORDINATOR' | 'LEADER' | null
}

export type ParishRole = 'USER' | 'ADMIN' | 'SUPERUSER'
export type Capability = 'MANAGE_USERS' | 'MANAGE_PROFILES' | 'MANAGE_ORGANIZATIONS'
  | 'APPROVE_ANY_MEMBERSHIP' | 'ASSIGN_COORDINATORS' | 'ASSIGN_ADMIN' | 'MANAGE_ORGANIZATION_CATALOG' | 'DELETE_USERS'

export type ParticipationRequest = Membership & { canApprove: boolean }
export type ParticipationInbox = { requests: ParticipationRequest[]; focused: ParticipationRequest | null }

const organizationTypes: Record<string, string> = {
  MOVEMENT: 'Movimento',
  MUSIC_GROUP: 'Grupo musical',
  PASTORAL: 'Pastoral',
  MINISTRY: 'Ministério',
}

const labels: Record<string, string> = {
  PENDING: 'Pendente',
  APPROVED: 'Aprovada',
  USER: 'Usuário comum',
  ADMIN: 'Administrador',
  SUPERUSER: 'Superusuário',
  MEMBER: 'Integrante',
  COORDINATOR: 'Coordenador',
  LEADER: 'Líder musical',
}

export function organizationType(type: string) {
  return Object.hasOwn(organizationTypes, type) ? organizationTypes[type] : type
}

export function participationLabel(value: string) {
  return Object.hasOwn(labels, value) ? labels[value] : value
}

export function organizationLeadership(type: string) {
  return type === 'MUSIC_GROUP' ? 'LEADER' : 'COORDINATOR'
}

export function membershipRoleLabel(role: NonNullable<Membership['role']>, type: string) {
  return participationLabel(role === 'COORDINATOR' ? organizationLeadership(type) : role)
}

export function canApproveMembership(user: CurrentUser, membership: Membership) {
  return membership.status === 'PENDING' && (
    Boolean(user.capabilities?.includes('APPROVE_ANY_MEMBERSHIP'))
    || (user.memberships ?? []).some((own) => own.status === 'APPROVED'
      && (own.role === organizationLeadership(own.organization.type) || own.role === 'COORDINATOR')
      && own.organization.id === membership.organization.id)
  )
}

function participationRequest(path: string, token: string, signal: AbortSignal, options?: RequestInit) {
  return request(path, {
    ...options,
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
      ...options?.headers,
    },
    signal,
  })
}

const membershipEndpoint = '/api/v1/membership-requests'

export async function getOrganizations(token: string, signal: AbortSignal): Promise<Organization[]> {
  const response = await participationRequest('/api/v1/organizations', token, signal)
  return response.json()
}

export async function getMemberships(token: string, signal: AbortSignal): Promise<Membership[]> {
  const response = await participationRequest(membershipEndpoint, token, signal)
  return response.json()
}

async function getFocusedRequest(token: string, signal: AbortSignal, id: string): Promise<Membership | null> {
  try {
    const response = await participationRequest(`${membershipEndpoint}/${encodeURIComponent(id)}`, token, signal)
    return await response.json()
  } catch (failure) {
    if (failure instanceof ApiError && [403, 404].includes(failure.status)) return null
    throw failure
  }
}

export async function getParticipationInbox(token: string, signal: AbortSignal, focusedId: string | null): Promise<ParticipationInbox> {
  const [user, memberships, target] = await Promise.all([
    getCurrentUser(token, signal),
    getMemberships(token, signal),
    focusedId ? getFocusedRequest(token, signal, focusedId) : null,
  ])
  const withCapabilities = (item: Membership) => ({ ...item, canApprove: canApproveMembership(user, item) })
  return { requests: memberships.filter(({ id }) => id !== focusedId).map(withCapabilities),
    focused: target ? withCapabilities(target) : null }
}

export async function approveParticipation(token: string, id: string, signal: AbortSignal): Promise<Membership> {
  const response = await participationRequest(`${membershipEndpoint}/${encodeURIComponent(id)}/approval`, token, signal, { method: 'PUT' })
  return response.json()
}

export async function updateMembershipRole(
  token: string,
  id: string,
  role: NonNullable<Membership['role']>,
  signal: AbortSignal,
): Promise<Membership> {
  const response = await participationRequest(`${membershipEndpoint}/${encodeURIComponent(id)}/role`, token, signal, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role }),
  })
  return response.json()
}
