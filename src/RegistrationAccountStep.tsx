import { ActionButton, PortalInput, PortalSelect } from './portalTheme'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent, HTMLInputTypeAttribute } from 'react'
import type { RegistrationAccount, RegistrationAddress } from './registration'

export const states = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA',
  'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
]

type Field =
  | keyof Omit<RegistrationAccount, 'address'>
  | keyof RegistrationAddress
  | 'confirmPassword'

function digitsOnly(value: string) {
  return value.replace(/\D/g, '')
}

export function maskField(value: string, name: 'phone' | 'postalCode', cursor = value.length, previous = '', inputType = '') {
  let digits = digitsOnly(value)
  let position = digitsOnly(value.slice(0, cursor)).length
  if (name === 'phone' && /^55\d{11}$/.test(digits)) {
    digits = digits.slice(2)
    position = Math.max(0, position - 2)
  }
  if (value.length < previous.length && digits === digitsOnly(previous)) {
    const index = inputType === 'deleteContentBackward' ? position - 1
      : inputType === 'deleteContentForward' ? position : -1
    if (index >= 0 && index < digits.length) {
      digits = digits.slice(0, index) + digits.slice(index + 1)
      position = index
    }
  }
  digits = digits.slice(0, name === 'phone' ? 11 : 8)
  const formatted = name === 'phone'
    ? (digits ? '(' + digits.slice(0, 2) : '') + (digits.length > 2 ? ') ' + digits.slice(2, 7) : '')
      + (digits.length > 7 ? '-' + digits.slice(7) : '')
    : digits.slice(0, 2) + (digits.length > 2 ? '.' + digits.slice(2, 5) : '')
      + (digits.length > 5 ? '-' + digits.slice(5) : '')
  let caret = 0
  for (const character of formatted) {
    if (position <= 0) break
    caret++
    if (/\d/.test(character)) position--
  }
  return { formatted, caret }
}

function Input({ name, label, initial = '', type = 'text', autoComplete, maxLength, required = true, error, inputMode }: {
  name: Field
  label: string
  initial?: string
  type?: HTMLInputTypeAttribute
  autoComplete?: string
  maxLength?: number
  required?: boolean
  error?: string
  inputMode?: 'numeric' | 'tel'
}) {
  const id = `registration-${name}`
  const masked = name === 'phone' || name === 'postalCode' ? name : null
  const initialValue = masked ? maskField(initial, masked).formatted : initial
  const previous = useRef(initialValue)
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <PortalInput id={id} name={name} type={type} defaultValue={initialValue} autoComplete={autoComplete} maxLength={maxLength}
        required={required} inputMode={inputMode} autoCapitalize={name === 'username' ? 'none' : undefined}
        spellCheck={name === 'username' ? false : undefined} aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined} onChange={masked ? (event) => {
          const input = event.currentTarget
          const { formatted, caret } = maskField(input.value, masked, input.selectionStart ?? input.value.length,
            previous.current, (event.nativeEvent as InputEvent).inputType)
          if (input.value !== formatted) {
            input.value = formatted
            input.setSelectionRange(caret, caret)
          }
          previous.current = formatted
        } : undefined} />
      {error && <small className="field-error" id={`${id}-error`}>{error}</small>}
    </div>
  )
}

export function RegistrationAccountStep({ account, onNext, onExit, exitLabel, optionalDetails }: {
  account: RegistrationAccount | null
  onNext: (account: RegistrationAccount) => void
  onExit: () => void
  exitLabel: string
  optionalDetails: boolean
}) {
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})
  const [unnumbered, setUnnumbered] = useState(account?.address?.number === 'S/N')
  const form = useRef<HTMLFormElement>(null)
  const address = account?.address

  useEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus()
  }, [errors])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const read = (name: Field) => String(data.get(name) ?? '').trim()
    const password = String(data.get('password') ?? '')
    const phone = read('phone')
    const phoneDigits = phone.replace(/\D/g, '')
    const postalCode = digitsOnly(read('postalCode'))
    const nextErrors: Partial<Record<Field, string>> = {}
    const name = read('name')
    const email = read('email')
    const hasAddress = unnumbered || (['postalCode', 'street', 'number', 'complement', 'neighborhood', 'city', 'state'] as const)
      .some((field) => read(field) !== '')
    const requireAddress = !optionalDetails
    const number = unnumbered ? 'S/N' : read('number')
    const requiredText: Field[] = ['username']
    if (!optionalDetails) requiredText.push('name')
    if (requireAddress) requiredText.push('street', 'neighborhood', 'city', 'state')

    for (const field of requiredText) {
      if (!read(field)) nextErrors[field] = 'Preencha este campo.'
    }
    if ((requireAddress || number) && !/^(?:S\/N|[0-9][0-9A-Z /-]{0,14})$/i.test(number)) {
      nextErrors.number = 'Informe um número válido ou marque a opção sem número.'
    }
    if ((requireAddress || postalCode) && !/^\d{8}$/.test(postalCode)) nextErrors.postalCode = 'Informe os oito dígitos do CEP.'
    const validPhone = /^\+?[\d(). -]{11,27}$/.test(phone)
      && (/^55[1-9]\d9\d{8}$/.test(phoneDigits) || (!phone.startsWith('+') && /^[1-9]\d9\d{8}$/.test(phoneDigits)))
    if ((!optionalDetails || phone) && !validPhone) {
      nextErrors.phone = 'Informe um celular brasileiro com DDD, por exemplo (79) 91234-5678.'
    }
    if (optionalDetails && email && !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email)) {
      nextErrors.email = 'Informe um e-mail válido.'
    }
    if (!password.trim() || [...password].length < 8 || new TextEncoder().encode(password).length > 72) {
      nextErrors.password = 'Use pelo menos 8 caracteres e até 72 bytes em UTF-8.'
    }
    if (password !== data.get('confirmPassword')) nextErrors.confirmPassword = 'As senhas estão diferentes.'
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors)
      return
    }

    onNext({
      name: optionalDetails && !name ? undefined : name,
      username: read('username'),
      password,
      email: optionalDetails && !email ? undefined : email,
      phone: optionalDetails && !phone ? undefined : phoneDigits.length === 13 ? phoneDigits.slice(2) : phoneDigits,
      address: requireAddress || hasAddress ? {
        postalCode: postalCode || undefined,
        street: read('street') || undefined,
        number: number || undefined,
        ...(read('complement') ? { complement: read('complement') } : {}),
        neighborhood: read('neighborhood') || undefined,
        city: read('city') || undefined,
        state: read('state') || undefined,
      } : undefined,
    })
  }

  return (
    <form ref={form} onSubmit={submit} aria-labelledby="registration-step">
      {optionalDetails && <p className="field-hint">Neste ambiente de testes, informe o usuário e confirme a senha. Os demais dados são opcionais.</p>}
      <div className="registration-fields">
        <Input name="name" label="Nome completo" initial={account?.name} autoComplete="name" maxLength={255} required={!optionalDetails} error={errors.name} />
        <Input name="username" label="Usuário" initial={account?.username} autoComplete="username" maxLength={255} error={errors.username} />
        <Input name="email" label="E-mail" initial={account?.email} type="email" autoComplete="email" maxLength={255} required={!optionalDetails} error={errors.email} />
        <Input name="phone" label="Celular com DDD" initial={account?.phone} type="tel" autoComplete="tel" inputMode="numeric" required={!optionalDetails} error={errors.phone} />
        <Input name="password" label="Senha" initial={account?.password} type="password" autoComplete="new-password" error={errors.password} />
        <Input name="confirmPassword" label="Confirmar senha" initial={account?.password} type="password" autoComplete="new-password" error={errors.confirmPassword} />
      </div>
      <fieldset className="registration-address">
        <legend>{optionalDetails ? 'Endereço no Brasil (opcional)' : 'Endereço no Brasil'}</legend>
        <div className="registration-fields">
          <Input name="postalCode" label="CEP" initial={address?.postalCode} autoComplete="postal-code" inputMode="numeric" required={!optionalDetails} error={errors.postalCode} />
          <Input name="street" label="Logradouro" initial={address?.street} autoComplete="address-line1" maxLength={100} required={!optionalDetails} error={errors.street} />
          <div className="field">
            <label htmlFor="registration-number">Número</label>
            <PortalInput id="registration-number" name="number" defaultValue={address?.number === 'S/N' ? '' : address?.number}
              disabled={unnumbered} required={!unnumbered && !optionalDetails} maxLength={15} aria-invalid={!unnumbered && errors.number ? true : undefined}
              aria-describedby={!unnumbered && errors.number ? 'registration-number-error' : undefined} />
            {!unnumbered && errors.number && <small className="field-error" id="registration-number-error">{errors.number}</small>}
            <label className="choice"><PortalInput type="checkbox" checked={unnumbered} onChange={(event) => setUnnumbered(event.target.checked)} /> Sem número (S/N)</label>
          </div>
          <Input name="complement" label="Complemento (opcional)" initial={address?.complement} autoComplete="address-line2" maxLength={80} required={false} />
          <Input name="neighborhood" label="Bairro" initial={address?.neighborhood} autoComplete="address-level3" maxLength={80} required={!optionalDetails} error={errors.neighborhood} />
          <Input name="city" label="Município" initial={address?.city} autoComplete="address-level2" maxLength={80} required={!optionalDetails} error={errors.city} />
          <div className="field">
            <label htmlFor="registration-state">UF</label>
            <PortalSelect id="registration-state" name="state" autoComplete="address-level1" defaultValue={address?.state ?? ''}
              required={!optionalDetails} aria-invalid={errors.state ? true : undefined}
              aria-describedby={errors.state ? 'registration-state-error' : undefined}>
              <option value="" disabled={!optionalDetails}>Selecione a UF</option>
              {states.map((state) => <option key={state} value={state}>{state}</option>)}
            </PortalSelect>
            {errors.state && <small className="field-error" id="registration-state-error">{errors.state}</small>}
          </div>
        </div>
      </fieldset>
      <div className="registration-actions">
        <ActionButton className="primary" type="submit">Continuar</ActionButton>
        <ActionButton className="secondary" type="button" onClick={onExit}>{exitLabel}</ActionButton>
      </div>
    </form>
  )
}
