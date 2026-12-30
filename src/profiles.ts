import { request } from './auth'

export const profileAdminPath = '/perfis'

export type Permission = {
  id: string
  name: string
}

export type ProfileSummary = {
  id: string
  name: string
  protected: boolean
}

export type Profile = ProfileSummary & { permissions: Permission[] }

export function isProtectedProfile(profile: ProfileSummary) {
  return profile.protected || profile.name.toUpperCase() === 'ADMIN'
}

const profilesEndpoint = '/api/v1/profiles'

export async function getPermissions(token: string, signal: AbortSignal): Promise<Permission[]> {
  const response = await request('/api/v1/permissions', {
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
    signal,
  })
  return response.json()
}

export async function getProfiles(token: string, signal: AbortSignal): Promise<Profile[]> {
  const response = await request(profilesEndpoint, {
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
    signal,
  })
  return response.json()
}

export async function createProfile(
  token: string,
  name: string,
  permissionIds: string[],
  signal: AbortSignal,
): Promise<Profile> {
  const response = await request(profilesEndpoint, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ name, permissionIds }),
    signal,
  })
  return response.json()
}

export async function updateProfilePermissions(
  token: string,
  id: string,
  permissionIds: string[],
  signal: AbortSignal,
): Promise<Profile> {
  const response = await request(`${profilesEndpoint}/${encodeURIComponent(id)}/permissions`, {
    method: 'PUT',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ permissionIds }),
    signal,
  })
  return response.json()
}
