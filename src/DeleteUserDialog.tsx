import { ActionButton, PortalInput } from './portalTheme'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError } from './auth'
import type { User } from './users'

export function DeleteUserDialog({ user, onCancel, onDelete }: {
  user: User
  onCancel: () => void
  onDelete: (username: string, password: string, signal: AbortSignal) => Promise<void>
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const pending = useRef<AbortController | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const node = dialog.current
    node?.showModal()
    return () => {
      pending.current?.abort()
      if (node?.open) node.close()
    }
  }, [])

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current) return
    const form = event.currentTarget
    const fields = new FormData(form)
    const username = String(fields.get('targetUsername') ?? '').trim()
    const passwordField = form.elements.namedItem('operatorPassword') as HTMLInputElement
    const password = passwordField.value
    passwordField.value = ''
    if (username !== user.username) {
      setError('Digite exatamente o nome de usuário da conta escolhida.')
      form.querySelector<HTMLInputElement>('#delete-target-username')?.focus()
      return
    }
    if (!password) {
      setError('Informe sua própria senha para confirmar.')
      passwordField.focus()
      return
    }

    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setError('')
    try {
      await onDelete(username, password, controller.signal)
    } catch (failure) {
      if (controller.signal.aborted) return
      const status = failure instanceof ApiError ? failure.status : undefined
      setError(status === 403 ? 'Exclusão negada. Confira sua senha e sua permissão para apagar a conta.'
        : status === 409 ? 'A conta está protegida ou foi alterada. Atualize a lista e confira o estado.'
        : status === 429 ? 'Limite de tentativas atingido. Aguarde antes de tentar novamente.'
        : status === 400 ? 'Os dados de confirmação não conferem.'
        : 'Não foi possível confirmar a exclusão. Confira a lista antes de tentar novamente.')
    } finally {
      pending.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return (
    <dialog className="delete-dialog" ref={dialog} aria-labelledby="delete-title" aria-describedby="delete-impact"
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onCancel()
      }}>
      <h2 id="delete-title">Apagar usuário</h2>
      <p id="delete-impact"><strong>{user.name} ({user.username})</strong> perderá o acesso. A exclusão é permanente.</p>
      <form onSubmit={(event) => void confirm(event)}>
        <div className="field">
          <label htmlFor="delete-target-username">Nome de usuário da conta escolhida</label>
          <PortalInput id="delete-target-username" name="targetUsername" autoComplete="off" autoCapitalize="none" spellCheck={false} required disabled={busy} />
        </div>
        <div className="field">
          <label htmlFor="delete-operator-password">Sua senha</label>
          <PortalInput id="delete-operator-password" name="operatorPassword" type="password" autoComplete="current-password" required disabled={busy} />
        </div>
        {error && <p className="feedback" role="alert">{error}</p>}
        <div className="registration-actions">
          <ActionButton className="secondary" type="button" onClick={onCancel} disabled={busy}>Cancelar</ActionButton>
          <ActionButton className="primary danger" type="submit" disabled={busy}>{busy ? 'Apagando…' : 'Apagar permanentemente'}</ActionButton>
        </div>
      </form>
    </dialog>
  )
}
