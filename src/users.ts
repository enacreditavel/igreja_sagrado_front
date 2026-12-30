import { request } from './auth'
import type { ParishRole } from './participation'
import type { ProfileSummary } from './profiles'
import type { RegistrationAccount } from './registration'

export const userAdminPath = '/usuarios'
// InitializeAdministrator uses this fixed account for local recovery.
const bootstrapUserId = 'c5617aba-a8ad-42c9-bb03-66e1e15f7ca1'

export type User = {
  id: string
  name: string
  username: string
  email: string
  phone: string | null
  address: string | null
  profiles: ProfileSummary[]
  parishRole?: ParishRole
}

type NewUser = RegistrationAccount & { organizationIds?: string[] }

export function isDeletionEligible(user: User, actorId: string) {
  return user.id !== actorId && user.id !== bootstrapUserId
}

const usersEndpoint = '/api/v1/users'

export async function getUsers(token: string, signal: AbortSignal): Promise<User[]> {
  const response = await request(usersEndpoint, {
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    signal,
  })
  return response.json()
}

export async function createUser(token: string, user: NewUser, signal: AbortSignal): Promise<User> {
  const response = await request(usersEndpoint, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(user),
    signal,
  })
  return response.json()
}

export async function resetPassword(token: string, id: string, password: string, signal: AbortSignal) {
  await request(`${usersEndpoint}/${encodeURIComponent(id)}/password`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ password }),
    signal,
  })
}

export async function replaceUserProfiles(
  token: string,
  id: string,
  profileIds: string[],
  signal: AbortSignal,
): Promise<User> {
  const response = await request(`${usersEndpoint}/${encodeURIComponent(id)}/profiles`, {
    method: 'PUT',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ profileIds }),
    signal,
  })
  return response.json()
}

export async function updateParishRole(
  token: string,
  id: string,
  parishRole: 'USER' | 'ADMIN',
  signal: AbortSignal,
): Promise<User> {
  const response = await request(`${usersEndpoint}/${encodeURIComponent(id)}/parish-role`, {
    method: 'PUT',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ parishRole }),
    signal,
  })
  return response.json()
}

export async function deleteUser(token: string, id: string, username: string, password: string, signal: AbortSignal) {
  await request(`${usersEndpoint}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
    signal,
  })
}
