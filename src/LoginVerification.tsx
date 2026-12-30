import { ActionButton, PortalInput } from './portalTheme'
import { useEffect, useRef, useState } from 'react'
import { ApiError, requestVerification, verifyLogin } from './auth'
import type { Channel, VerificationAttempt, VerificationReceipt } from './auth'

const clockFormat = new Intl.DateTimeFormat('pt-BR', { timeStyle: 'short', timeZone: 'America/Maceio' })
const channelLabel = (channel: Channel) => channel === 'EMAIL' ? 'E-mail' : 'SMS'

export function LoginVerification({ attempt, onSignIn, onCancel }: {
  attempt: VerificationAttempt
  onSignIn: (token: string) => void
  onCancel: () => void
}) {
  const [channel, setChannel] = useState<Channel | null>(attempt.channels.length === 1 ? attempt.channels[0].channel : null)
  const [receipt, setReceipt] = useState<VerificationReceipt | null>(null)
  const [choosing, setChoosing] = useState(true)
  const [code, setCode] = useState('')
  const [now, setNow] = useState(Date.now)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [closed, setClosed] = useState(false)
  const pending = useRef<AbortController | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const attemptExpired = closed || now >= Date.parse(attempt.expiresAt)
  const codeExpired = receipt !== null && now >= Date.parse(receipt.expiresAt)
  const seconds = receipt ? Math.max(0, Math.ceil((Date.parse(receipt.resendAvailableAt) - now) / 1000)) : 0
  const canSend = !attemptExpired && seconds === 0 && !busy

  useEffect(() => {
    heading.current?.focus()
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => {
      window.clearInterval(timer)
      pending.current?.abort()
    }
  }, [])

  async function perform(action: 'send' | 'resend' | 'verify') {
    if (pending.current || Date.now() >= Date.parse(attempt.expiresAt) || attemptExpired) return
    if (action !== 'verify' && receipt && Date.now() < Date.parse(receipt.resendAvailableAt)) return
    if (action === 'verify' && (!receipt || Date.now() >= Date.parse(receipt.expiresAt) || !/^[0-9]{6}$/.test(code))) return
    if (action === 'send' && !channel) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (action === 'verify') {
        const token = await verifyLogin(attempt.attemptId, code, controller.signal)
        if (!controller.signal.aborted) onSignIn(token)
      } else {
        const result = await requestVerification(attempt.attemptId, action === 'send' ? channel : null, controller.signal)
        if (controller.signal.aborted) return
        setReceipt(result)
        setCode('')
        setChoosing(false)
        setNotice(action === 'resend' ? 'Código reenviado.' : 'Código enviado.')
      }
    } catch (failure) {
      if (controller.signal.aborted) return
      const status = failure instanceof ApiError ? failure.status : undefined
      if (status === 404 || status === 409 || (status === 410 && action !== 'verify')) setClosed(true)
      setError(status === 429 ? 'Limite de tentativas atingido. Aguarde antes de tentar novamente.'
        : status === 400 && action === 'verify' ? 'Código inválido. Confira os dígitos.'
        : status === 410 && action === 'verify' ? 'O código expirou. Solicite outro código.'
        : status === 404 || status === 409 || status === 410 ? 'A tentativa terminou. Volte ao login para começar novamente.'
        : action === 'verify' ? 'Não foi possível confirmar o código agora.'
        : 'Não foi possível entregar o código. Tente novamente ou escolha outro canal disponível.')
    } finally {
      pending.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return (
    <div className="registration">
      <h1 id="page-title" ref={heading} tabIndex={-1}>Confirmar primeiro acesso</h1>
      {error && <p className="feedback" role="alert">{error}</p>}
      {notice && <p className="feedback success" role="status">{notice}</p>}
      {attemptExpired && !error && <p className="description" role="status">A tentativa expirou. Volte ao login para começar novamente.</p>}
      {!attemptExpired && (choosing || !receipt) && (
        <form className="registration-code" onSubmit={(event) => {
          event.preventDefault()
          void perform(receipt?.channel === channel ? 'resend' : 'send')
        }}>
          <fieldset disabled={busy}>
            <legend>Escolha como receber o código</legend>
            {attempt.channels.map((option) => (
              <label className="choice" key={option.channel}>
                <PortalInput type="radio" name="verification-channel" value={option.channel}
                  checked={channel === option.channel} onChange={() => setChannel(option.channel)} required />
                <span>{channelLabel(option.channel)} · {option.maskedDestination}</span>
              </label>
            ))}
          </fieldset>
          {seconds > 0 && <p className="field-hint">Novo envio disponível em {Math.floor(seconds / 60)} min {String(seconds % 60).padStart(2, '0')} s.</p>}
          <div className="registration-actions">
            {attempt.channels.length > 0 && <ActionButton className="primary" disabled={!channel || !canSend}>Enviar código</ActionButton>}
            {receipt && <ActionButton className="secondary" type="button" disabled={busy} onClick={() => setChoosing(false)}>Voltar ao código</ActionButton>}
          </div>
          {attempt.channels.length === 0 && <p className="description">Esta conta não tem um canal de confirmação disponível.</p>}
        </form>
      )}
      {!attemptExpired && !choosing && receipt && (
        <form className="registration-code" onSubmit={(event) => {
          event.preventDefault()
          void perform('verify')
        }}>
          <p className="description">{channelLabel(receipt.channel)} · <strong>{receipt.maskedDestination}</strong></p>
          <div className="field">
            <label htmlFor="login-code">Código de confirmação</label>
            <PortalInput id="login-code" name="code" type="text" inputMode="numeric" autoComplete="one-time-code"
              maxLength={6} pattern="[0-9]{6}" required readOnly={busy}
              value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))} />
          </div>
          {codeExpired ? <p className="field-hint">O código expirou.</p> : Number.isFinite(Date.parse(receipt.expiresAt))
            && <p className="field-hint">Válido até {clockFormat.format(new Date(receipt.expiresAt))} (horário de Aracaju).</p>}
          <p className="field-hint">{seconds > 0 ? `Reenvio disponível em ${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, '0')} s.` : 'Reenvio disponível.'}</p>
          <div className="registration-actions">
            <ActionButton className="primary" disabled={busy || codeExpired}>Confirmar e entrar</ActionButton>
            <ActionButton className="secondary" type="button" disabled={!canSend} onClick={() => void perform('resend')}>Reenviar código</ActionButton>
            {attempt.channels.length > 1 && <ActionButton className="secondary" type="button" disabled={busy} onClick={() => {
              setNotice('')
              setChoosing(true)
            }}>Trocar canal</ActionButton>}
          </div>
        </form>
      )}
      {busy && <p className="field-hint" role="status">Aguarde…</p>}
      <ActionButton className="secondary" type="button" disabled={busy} onClick={onCancel}>Cancelar e voltar ao login</ActionButton>
    </div>
  )
}
