import type { Capability, Membership, ParishRole } from './participation'

export type CurrentUser = {
  id: string
  username: string
  authorities: string[]
  parishRole?: ParishRole
  capabilities?: Capability[]
  memberships?: Membership[]
}

export function hasCapability(user: CurrentUser, capability: Capability) {
  if (user.capabilities) return user.capabilities.includes(capability)
  return (capability === 'MANAGE_USERS' || capability === 'MANAGE_PROFILES')
    && user.authorities.includes('ROLE_HOMELANDER')
}

export class ApiError extends Error {
  constructor(readonly status: number) {
    super('Falha na solicitação à API.')
  }
}

export async function request(path: string, options: RequestInit) {
  const response = await fetch(path, { ...options, cache: 'no-store' })

  if (!response.ok) {
    throw new ApiError(response.status)
  }

  return response
}

export type Channel = 'EMAIL' | 'SMS'
type VerificationChannel = { channel: Channel; maskedDestination: string }
export type VerificationAttempt = {
  state: 'VERIFICATION_REQUIRED'
  attemptId: string
  expiresAt: string
  channels: VerificationChannel[]
}

export type VerificationReceipt = VerificationChannel & {
  attemptId: string
  expiresAt: string
  resendAvailableAt: string
}

const jsonHeaders = { Accept: 'application/json', 'Content-Type': 'application/json' }

async function readToken(response: Response): Promise<string> {
  const { token } = await response.json()
  if (typeof token !== 'string' || !token) throw new Error('A API retornou uma sessão inválida.')
  return token
}

export async function login(username: string, password: string, signal: AbortSignal): Promise<{ token: string } | VerificationAttempt> {
  const response = await request('/api/auth/login', {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ username, password }),
    signal,
  })
  if (response.status === 202) {
    const attempt = await response.json()
    if (attempt.state !== 'VERIFICATION_REQUIRED' || typeof attempt.attemptId !== 'string' || !Array.isArray(attempt.channels)) {
      throw new Error('A API retornou uma confirmação inválida.')
    }
    return attempt
  }
  return { token: await readToken(response) }
}

export async function requestVerification(id: string, channel: Channel | null, signal: AbortSignal): Promise<VerificationReceipt> {
  const action = channel ? 'send' : 'resend'
  const response = await request(`/api/auth/login/verification/${encodeURIComponent(id)}/${action}`, {
    method: 'POST',
    headers: channel ? jsonHeaders : { Accept: 'application/json' },
    body: channel ? JSON.stringify({ channel }) : undefined,
    signal,
  })
  return response.json()
}

export async function verifyLogin(id: string, code: string, signal: AbortSignal) {
  const response = await request(`/api/auth/login/verification/${encodeURIComponent(id)}/verify`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ code }),
    signal,
  })
  return readToken(response)
}

export async function getCurrentUser(token: string, signal?: AbortSignal): Promise<CurrentUser> {
  const response = await request('/api/auth/me', {
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    signal,
  })
  return response.json()
}
