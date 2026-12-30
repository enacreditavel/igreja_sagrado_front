import { request } from './auth'
import type { CurrentUser } from './auth'
import { hasCapability } from './auth'
import type { Organization } from './participation'

export const organizationAdminPath = '/organizacoes'
export const organizationKinds = ['MOVEMENT', 'MINISTRY', 'PASTORAL', 'MUSIC_GROUP'] as const
export type OrganizationKind = typeof organizationKinds[number]
export type ManagedOrganization = Organization & {
  type: OrganizationKind
  active: boolean
  movementId: string | null
  musicMinistryId: string | null
}

export function canManageOrganizations(user: CurrentUser) {
  return user.parishRole === 'SUPERUSER' && hasCapability(user, 'MANAGE_ORGANIZATION_CATALOG')
}

const endpoint = '/api/v1/organizations'
const managed = endpoint + '/manage'

export async function listManagedOrganizations(token: string, signal: AbortSignal, filters?: {
  type?: OrganizationKind
  active?: boolean
}): Promise<ManagedOrganization[]> {
  const query = new URLSearchParams()
  if (filters?.type) query.set('type', filters.type)
  if (filters?.active !== undefined) query.set('active', String(filters.active))
  const response = await request(query.size ? `${managed}?${query}` : managed, {
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` }, signal,
  })
  return response.json()
}

export async function saveOrganization(
  token: string, data: { name: string; movementId: string | null; type: OrganizationKind },
  signal: AbortSignal, id?: string,
): Promise<ManagedOrganization> {
  const { name, movementId, type } = data
  const response = await request(id ? `${managed}/${encodeURIComponent(id)}` : endpoint, {
    method: id ? 'PUT' : 'POST',
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(id ? { name, movementId } : { name, movementId, type }),
    signal,
  })
  return response.json()
}

export async function setOrganizationActive(token: string, id: string, active: boolean, signal: AbortSignal): Promise<ManagedOrganization> {
  const response = await request(`${managed}/${encodeURIComponent(id)}/state`, {
    method: 'PUT',
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ active }),
    signal,
  })
  return response.json()
}
