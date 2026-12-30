import { request } from './auth'
import type { Organization } from './participation'

export const registrationPath = '/criar-conta'

export type RegistrationAddress = {
  postalCode?: string
  street?: string
  number?: string
  complement?: string
  neighborhood?: string
  city?: string
  state?: string
}

export type RegistrationAccount = {
  name?: string
  username: string
  password: string
  email?: string
  phone?: string
  address?: RegistrationAddress
}

const endpoint = '/api/auth/registration'
const jsonHeaders = { Accept: 'application/json', 'Content-Type': 'application/json' }

export async function allowsOptionalRegistrationDetails(signal: AbortSignal) {
  if (!import.meta.env.DEV || import.meta.env.MODE !== 'first-login-local') return false
  const response = await request(`${endpoint}/options`, { headers: { Accept: 'application/json' }, signal })
  const options = await response.json()
  return options?.profileDetailsRequired === false
}

export async function getRegistrationOrganizations(signal: AbortSignal): Promise<Organization[]> {
  const response = await request(`${endpoint}/organizations`, { headers: { Accept: 'application/json' }, signal })
  return response.json()
}

export async function createPublicAccount(
  account: RegistrationAccount,
  organizationIds: string[],
  signal: AbortSignal,
) {
  await request(endpoint, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ ...account, organizationIds }),
    signal,
  })
}
