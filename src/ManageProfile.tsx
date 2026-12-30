import { useEffect, useRef, useState } from 'react'
import type { Dispatch, FormEvent, RefObject, SetStateAction } from 'react'
import EditRounded from '@mui/icons-material/EditRounded'
import { ActionButton, BackIcon, PortalInput, PortalSelect } from './portalTheme'
import { ApiError } from './auth'
import type { Channel } from './auth'
import type { RegistrationAddress } from './registration'
import { maskField, states } from './RegistrationAccountStep'
import { PortalLink, profilePath } from './PortalNavigation'
import type { Navigate } from './PortalNavigation'
import { profileManagementPath } from './PersonalProfile'

export const ownPasswordPath = '/perfil/gerenciar/senha'
const profileUrl = '/api/auth/me/profile'
const fields = ['name', 'address', 'email', 'phone'] as const
type Field = typeof fields[number]
type Profile = {
  username: string
  name: string | null
  email: string | null
  phone: string | null
  address: string | null
  structuredAddress: RegistrationAddress | null
  editableFields: string[]
}
type Receipt = { id: string; channel: Channel; expiresAt: string; resendAvailableAt: string }
export type ContactReceipts = Partial<Record<Channel, Receipt>>
type Props = { token: string; navigate: Navigate; onSessionEnd: (message: string) => void }

const labels: Record<Field, string> = { name: 'Nome', address: 'Endereço', email: 'E-mail', phone: 'Celular' }
const channels = { email: 'EMAIL', phone: 'SMS' } as const

class ProfileError extends ApiError {
  constructor(status: number, readonly code?: string) { super(status) }
}

async function profileRequest<T>(token: string, signal: AbortSignal, path = '', method = 'GET', body?: unknown): Promise<T> {
  const result = await fetch(profileUrl + path, {
    signal, method, cache: 'no-store',
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!result.ok) {
    const error = await result.json().catch(() => null)
    throw new ProfileError(result.status, error?.code)
  }
  return result.status === 204 ? undefined as T : result.json()
}

function errorMessage(failure: unknown, fallback: string, onSessionEnd: Props['onSessionEnd']) {
  if (!(failure instanceof ProfileError)) return fallback
  if (failure.status === 401) { onSessionEnd('Entre novamente para continuar.'); return '' }
  const messages: Record<string, string> = {
    INVALID_INPUT: 'Confira os dados informados e tente novamente.',
    INVALID_CREDENTIALS: 'A senha atual está incorreta.',
    NOT_FOUND: 'A solicitação está indisponível. Inicie uma nova alteração.',
    CONTACT_UNAVAILABLE: 'Este contato está indisponível. Informe outro.',
    VERIFICATION_INVALID: 'Código inválido. Confira os dígitos e tente novamente.',
    VERIFICATION_EXPIRED: 'O código expirou. Reenvie o código ou inicie uma nova alteração.',
    LIMIT_REACHED: 'Limite atingido. Aguarde antes de tentar novamente.',
    DELIVERY_UNAVAILABLE: 'Não foi possível enviar o código agora. Tente novamente em instantes.',
  }
  return messages[failure.code ?? ''] ?? fallback
}

function fieldText(data: FormData, name: string) { return String(data.get(name) ?? '').trim() }
function validPassword(value: string) { return Boolean(value.trim()) && [...value].length >= 8 && new TextEncoder().encode(value).length <= 72 }
function lockPending(work: RefObject<AbortController | null>) {
  if (work.current) return null
  const controller = new AbortController()
  work.current = controller
  return controller
}

const addressFields = [
  { key: 'postalCode', label: 'CEP', autoComplete: 'postal-code', maxLength: 10 },
  { key: 'street', label: 'Logradouro', autoComplete: 'address-line1', maxLength: 100 },
  { key: 'number', label: 'Número ou S/N', autoComplete: 'off', maxLength: 15 },
  { key: 'complement', label: 'Complemento (opcional)', autoComplete: 'address-line2', maxLength: 80 },
  { key: 'neighborhood', label: 'Bairro', autoComplete: 'address-level3', maxLength: 80 },
  { key: 'city', label: 'Município', autoComplete: 'address-level2', maxLength: 80 },
] as const

function AddressFields({ address, previous }: { address: RegistrationAddress | null; previous: string | null }) {
  return <>
    {!address && previous && <p className="field-hint">Endereço cadastrado · {previous}</p>}
    <div className="profile-address-fields">
      {addressFields.map(({ key, label, autoComplete, maxLength }, index) => (
        <label key={key}>{label}<PortalInput name={key} required={key !== 'complement'} maxLength={maxLength} autoComplete={autoComplete}
          inputMode={key === 'postalCode' ? 'numeric' : undefined} autoFocus={index === 0}
          defaultValue={key === 'postalCode' ? maskField(address?.postalCode ?? '', 'postalCode').formatted : address?.[key] ?? ''} /></label>
      ))}
      <label>UF<PortalSelect name="state" autoComplete="address-level1" defaultValue={address?.state ?? ''} required>
        <option value="" disabled>Selecione a UF</option>
        {states.map((state) => <option key={state} value={state}>{state}</option>)}
      </PortalSelect></label>
    </div>
  </>
}

function addressFrom(data: FormData): RegistrationAddress {
  return {
    postalCode: fieldText(data, 'postalCode').replace(/\D/g, ''), street: fieldText(data, 'street'),
    number: fieldText(data, 'number').toUpperCase(), complement: fieldText(data, 'complement') || undefined,
    neighborhood: fieldText(data, 'neighborhood'), city: fieldText(data, 'city'), state: fieldText(data, 'state'),
  }
}

function ConfirmContact({ receipt, busy, onConfirm, onResend, onRestart }: {
  receipt: Receipt; busy: boolean; onConfirm: (code: string) => void; onResend: () => void; onRestart: () => void
}) {
  const [now, setNow] = useState(Date.now)
  const expired = now >= Date.parse(receipt.expiresAt)
  const wait = Math.max(0, Math.ceil((Date.parse(receipt.resendAvailableAt) - now) / 1000))
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  const isEmail = receipt.channel === 'EMAIL'
  return <form className="profile-contact-form" onSubmit={(event) => {
    event.preventDefault()
    const code = fieldText(new FormData(event.currentTarget), 'code')
    if (!expired && /^\d{6}$/.test(code)) onConfirm(code)
  }}>
    <h2>{isEmail ? 'Confirmar novo e-mail' : 'Confirmar novo celular'}</h2>
    <p className="field-hint">{expired ? 'O código expirou. Inicie uma nova alteração.' : isEmail
      ? 'Digite o código recebido no novo e-mail.' : 'Digite o código recebido por SMS no novo celular.'}</p>
    <label>Código<PortalInput name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
      pattern="[0-9]{6}" required disabled={busy || expired} /></label>
    <div className="profile-actions">
      {!expired && <ActionButton className="primary" type="submit" disabled={busy}>Confirmar</ActionButton>}
      {expired ? <ActionButton className="secondary" type="button" disabled={busy} onClick={onRestart}>Iniciar novamente</ActionButton>
       : <ActionButton className="secondary" type="button" disabled={busy || wait > 0}
        onClick={(event) => { event.currentTarget.form?.reset(); onResend() }}>
        {wait > 0 ? `Reenviar em ${wait} s` : 'Reenviar código'}
      </ActionButton>}
    </div>
  </form>
}

export function ProfileManagement({ token, navigate, onSessionEnd, receipts, setReceipts }: Props & {
  receipts: ContactReceipts
  setReceipts: Dispatch<SetStateAction<ContactReceipts>>
}) {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [editing, setEditing] = useState<Field | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const mutation = useRef<AbortController | null>(null)
  const editButtons = useRef<Partial<Record<Field, HTMLButtonElement | null>>>({})

  useEffect(() => {
    const work = new AbortController()
    profileRequest<Profile>(token, work.signal)
      .then((value) => { if (!work.signal.aborted) setProfile(value) })
      .catch((failure) => { if (!work.signal.aborted) setError(errorMessage(failure, 'Não foi possível consultar seu perfil.', onSessionEnd)) })
    return () => { work.abort(); mutation.current?.abort() }
  }, [token, onSessionEnd])

  function closeEditor() {
    const field = editing
    setEditing(null)
    if (field) requestAnimationFrame(() => editButtons.current[field]?.focus())
  }

  async function perform(operation: (signal: AbortSignal) => Promise<void>, fallback: string) {
    const work = lockPending(mutation)
    if (!work) return
    setPending(true); setNotice(''); setError('')
    try { await operation(work.signal) }
    catch (failure) { if (!work.signal.aborted) setError(errorMessage(failure, fallback, onSessionEnd)) }
    finally { mutation.current = null; if (!work.signal.aborted) setPending(false) }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editing || !profile?.editableFields.includes(editing)) return
    const data = new FormData(event.currentTarget)
    if (editing === 'email' || editing === 'phone') {
      const password = event.currentTarget.elements.namedItem('currentPassword')
      if (password instanceof HTMLInputElement) password.value = ''
      const channel = channels[editing]
      void perform(async (signal) => {
        const value = await profileRequest<Receipt>(token, signal, '/contact-changes', 'POST', {
          channel, destination: fieldText(data, editing), currentPassword: String(data.get('currentPassword') ?? ''),
        })
        if (signal.aborted) return
        setReceipts((previous) => ({ ...previous, [channel]: value }))
        setNotice('Código enviado. O contato atual continua em uso até a confirmação.')
        closeEditor()
      }, 'Não foi possível solicitar a alteração.')
      return
    }
    const payload = editing === 'name' ? { name: fieldText(data, 'name') } : { address: addressFrom(data) }
    if (payload.address && (!/^\d{8}$/.test(payload.address.postalCode ?? '') || !/^(S\/N|[0-9][0-9A-Z /-]{0,14})$/.test(payload.address.number ?? ''))) {
      setError('Confira o CEP e informe o número ou S/N.')
      return
    }
    void perform(async (signal) => {
      const value = await profileRequest<Profile>(token, signal, '', 'PATCH', payload)
      if (!signal.aborted) { setProfile(value); setNotice('Dados atualizados.'); closeEditor() }
    }, 'Não foi possível salvar os dados.')
  }

  function confirm(receipt: Receipt, code: string) {
    void perform(async (signal) => {
      const value = await profileRequest<Profile>(token, signal, `/contact-changes/${encodeURIComponent(receipt.id)}/confirm`, 'POST', { code })
      if (!signal.aborted) {
        setProfile(value)
        setReceipts((previous) => ({ ...previous, [receipt.channel]: undefined }))
        setNotice(receipt.channel === 'EMAIL' ? 'E-mail atualizado.' : 'Celular atualizado.')
      }
    }, 'Não foi possível confirmar o código.')
  }

  function resend(receipt: Receipt) {
    void perform(async (signal) => {
      const value = await profileRequest<Receipt>(token, signal, `/contact-changes/${encodeURIComponent(receipt.id)}/resend`, 'POST')
      if (!signal.aborted) { setReceipts((previous) => ({ ...previous, [receipt.channel]: value })); setNotice('Código reenviado.') }
    }, 'Não foi possível reenviar o código.')
  }

  return <>
    <PortalLink className="portal-back" to={profilePath} navigate={navigate} label="Voltar para o perfil"><BackIcon /></PortalLink>
    <h1 id="page-title">Gerenciar perfil</h1>
    {error && <p className="feedback profile-feedback" role="alert">{error}</p>}
    {notice && <p className="feedback success profile-feedback" role="status">{notice}</p>}
    {!profile && !error && <p role="status">Carregando perfil…</p>}
    {profile && <>
      <dl className="profile-data">
        <div><dt>Usuário</dt><dd>{profile.username}</dd></div>
        {fields.map((field) => <div key={field}>
          <dt>{labels[field]}</dt><dd>{profile[field] || 'Não informado'}</dd>
          {profile.editableFields.includes(field) && editing !== field && <ActionButton
            ref={(element) => { editButtons.current[field] = element }}
            className="portal-icon-button" type="button" aria-label={`Editar ${labels[field].toLowerCase()}`}
            disabled={pending} onClick={() => { setError(''); setNotice(''); setEditing(field) }}><EditRounded fontSize="small" /></ActionButton>}
        </div>)}
      </dl>
      {editing && <form key={editing} className="portal-edit-form profile-editor" onSubmit={save}>
        <h2>Editar {labels[editing].toLowerCase()}</h2>
        <fieldset disabled={pending}>
          {editing === 'address' ? <AddressFields address={profile.structuredAddress} previous={profile.address} />
            : editing === 'name' ? <label>Nome<PortalInput autoFocus name="name" autoComplete="name" maxLength={255} defaultValue={profile.name ?? ''} required /></label>
            : <>
              <label>{editing === 'email' ? 'Novo e-mail' : 'Novo celular'}<PortalInput autoFocus name={editing} required maxLength={editing === 'email' ? 255 : 32}
                type={editing === 'email' ? 'email' : 'tel'} autoComplete={editing === 'email' ? 'email' : 'tel'} /></label>
              <label>Senha atual<PortalInput name="currentPassword" type="password" autoComplete="current-password" required /></label>
            </>}
        </fieldset>
        <div className="profile-actions">
          <ActionButton className="primary" type="submit" disabled={pending}>{editing === 'email' || editing === 'phone' ? 'Enviar código' : 'Salvar'}</ActionButton>
          <ActionButton className="secondary" type="button" disabled={pending} onClick={closeEditor}>Cancelar</ActionButton>
        </div>
      </form>}
      {Object.values(receipts).map((receipt) => receipt && <ConfirmContact key={receipt.id + receipt.expiresAt}
        receipt={receipt} busy={pending} onConfirm={(code) => confirm(receipt, code)} onResend={() => resend(receipt)}
        onRestart={() => {
          setError(''); setNotice('')
          setReceipts((previous) => ({ ...previous, [receipt.channel]: undefined }))
          setEditing(receipt.channel === 'EMAIL' ? 'email' : 'phone')
        }} />)}
      <PortalLink className="portal-row profile-password-link" to={ownPasswordPath} navigate={navigate}>Redefinir senha<span aria-hidden="true">›</span></PortalLink>
    </>}
  </>
}

export function ChangeOwnPassword({ token, navigate, onSessionEnd, onChanged }: Props & { onChanged: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const mutation = useRef<AbortController | null>(null)
  useEffect(() => () => mutation.current?.abort(), [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    const currentPassword = String(values.get('currentPassword') ?? '')
    const newPassword = String(values.get('newPassword') ?? '')
    if (!validPassword(newPassword)) { setError('Use pelo menos 8 caracteres e até 72 bytes na nova senha.'); return }
    if (newPassword !== values.get('confirmPassword')) { setError('As novas senhas estão diferentes.'); return }
    const work = lockPending(mutation)
    if (!work) return
    setBusy(true); setError('')
    try {
      await profileRequest<void>(token, work.signal, '/password', 'PUT', { currentPassword, newPassword })
      if (!work.signal.aborted) { form.reset(); onChanged() }
    } catch (failure) {
      if (!work.signal.aborted) { setError(errorMessage(failure, 'Não foi possível redefinir a senha.', onSessionEnd)); form.reset() }
    } finally { mutation.current = null; if (!work.signal.aborted) setBusy(false) }
  }

  return <>
    <PortalLink className="portal-back" to={profileManagementPath} navigate={navigate} label="Voltar para Gerenciar perfil"><BackIcon /></PortalLink>
    <h1 id="page-title">Redefinir senha</h1>
    <form className="portal-edit-form" onSubmit={(event) => void submit(event)}>
      <label>Senha atual<PortalInput name="currentPassword" type="password" autoComplete="current-password" required readOnly={busy} /></label>
      <label>Nova senha<PortalInput name="newPassword" type="password" autoComplete="new-password" required readOnly={busy} /></label>
      <label>Confirmar nova senha<PortalInput name="confirmPassword" type="password" autoComplete="new-password" required readOnly={busy} /></label>
      {error && <p className="feedback" role="alert">{error}</p>}
      <ActionButton className="primary" type="submit" disabled={busy}>Redefinir senha</ActionButton>
    </form>
  </>
}
