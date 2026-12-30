import { ActionButton, BackIcon } from './portalTheme'
import { useEffect, useRef, useState } from 'react'
import { ApiError } from './auth'
import { OrganizationChoices } from './OrganizationFields'
import type { Organization } from './participation'
import { RegistrationAccountStep } from './RegistrationAccountStep'
import { allowsOptionalRegistrationDetails, createPublicAccount, getRegistrationOrganizations } from './registration'
import type { RegistrationAccount } from './registration'

type Catalog = { status: 'loading' | 'failed' } | { status: 'ready'; organizations: Organization[] }

function RegistrationOrganizationsStep({ selectedIds, onChange, onNext, onBack, loadOrganizations, busy, hint }: {
  selectedIds: string[]
  onChange: (ids: string[]) => void
  onNext: (ids: string[]) => void
  loadOrganizations: (signal: AbortSignal) => Promise<Organization[]>
  busy: boolean
  hint: string
  onBack: () => void
}) {
  const [catalog, setCatalog] = useState<Catalog>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    loadOrganizations(controller.signal)
      .then((organizations) => {
        if (!controller.signal.aborted) setCatalog({ status: 'ready', organizations })
      })
      .catch(() => {
        if (!controller.signal.aborted) setCatalog({ status: 'failed' })
      })
    return () => controller.abort()
  }, [attempt, loadOrganizations])

  const availableSelection = catalog.status === 'ready'
    ? selectedIds.filter((id) => catalog.organizations.some((item) => item.id === id))
    : []
  return (
    <>
      {catalog.status === 'loading' && <p className="description" role="status">Carregando organizações…</p>}
      {catalog.status === 'failed' && (
        <>
          <p className="feedback" role="alert">Não foi possível carregar as organizações.</p>
          <ActionButton className="secondary" type="button" onClick={() => {
            setCatalog({ status: 'loading' })
            setAttempt((current) => current + 1)
          }}>Tentar novamente</ActionButton>
        </>
      )}
      {catalog.status === 'ready' && (
        <fieldset disabled={busy}><OrganizationChoices organizations={catalog.organizations} selectedIds={selectedIds}
          onToggle={(id, checked) => onChange(checked ? [...selectedIds, id] : selectedIds.filter((item) => item !== id))}
          hint={hint} /></fieldset>
      )}
      {availableSelection.length > 100 && <p className="feedback" role="alert">Selecione até 100 organizações.</p>}
      <div className="registration-actions organization-step-actions">
        {availableSelection.length > 0 && (
          <ActionButton className="primary" type="button" disabled={busy || availableSelection.length > 100} onClick={() => {
            onNext(availableSelection)
          }}>Criar conta com as seleções</ActionButton>
        )}
        <ActionButton className={availableSelection.length > 0 ? 'secondary' : 'primary'} type="button" disabled={busy} onClick={() => onNext([])}>Criar conta sem organizações</ActionButton>
        <ActionButton className="secondary" type="button" onClick={onBack} disabled={busy}>Voltar aos dados</ActionButton>
      </div>
    </>
  )
}

type AccountFormProps = {
  onExit: () => void
  onSubmit: (account: RegistrationAccount, ids: string[], signal: AbortSignal, optionalDetails: boolean) => Promise<void>
  loadOrganizations: (signal: AbortSignal) => Promise<Organization[]>
  exitLabel: string
  organizationHint: string
}

export function AccountForm({ onExit, onSubmit, loadOrganizations, exitLabel, organizationHint }: AccountFormProps) {
  const [account, setAccount] = useState<RegistrationAccount | null>(null)
  const [participation, setParticipation] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [optionalDetails, setOptionalDetails] = useState(false)
  const pending = useRef<AbortController | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => { heading.current?.focus() }, [participation])
  useEffect(() => () => pending.current?.abort(), [])
  useEffect(() => {
    const controller = new AbortController()
    allowsOptionalRegistrationDetails(controller.signal)
      .then((allowed) => { if (!controller.signal.aborted) setOptionalDetails(allowed) })
      .catch(() => { /* Keep the production requirements when options are unavailable. */ })
    return () => controller.abort()
  }, [])

  async function submit(ids: string[]) {
    if (!account || pending.current) return
    setSelectedIds(ids)
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setError('')
    try {
      await onSubmit(account, ids, controller.signal, optionalDetails)
      if (!controller.signal.aborted) setAccount(null)
    } catch (failure) {
      if (controller.signal.aborted) return
      const status = failure instanceof ApiError ? failure.status : undefined
      setError(status === 400 ? 'Confira os dados e as organizações selecionadas.'
        : status === 409 ? 'Não foi possível criar a conta com os dados informados.'
        : status === 429 ? 'Muitas tentativas. Aguarde antes de tentar novamente.'
        : status === 403 ? 'Sua conta não tem permissão para criar usuários.'
        : 'Não foi possível criar a conta agora. Tente novamente.')
    } finally {
      pending.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return (
    <div className="registration">
      <p className="registration-progress">Etapa {participation ? '2' : '1'} de 2</p>
      <h2 id="registration-step" ref={heading} tabIndex={-1}>{participation ? 'Participação na comunidade' : 'Dados da conta'}</h2>
      {error && <p className="feedback" role="alert">{error}</p>}
      {busy && <p className="field-hint" role="status">Criando conta…</p>}
      {participation && account ? <RegistrationOrganizationsStep selectedIds={selectedIds} onChange={setSelectedIds}
        onNext={(ids) => void submit(ids)} onBack={() => { setError(''); setParticipation(false) }}
        busy={busy} hint={optionalDetails ? 'Cada seleção cria uma solicitação pendente para a organização.' : organizationHint} loadOrganizations={loadOrganizations} />
        : <RegistrationAccountStep account={account} onExit={onExit} exitLabel={exitLabel} optionalDetails={optionalDetails}
          onNext={(value) => { setAccount(value); setParticipation(true) }} />}
    </div>
  )
}

export function RegistrationPage({ onExit, onCreated }: { onExit: () => void; onCreated: (optionalDetails: boolean) => void }) {
  return (
    <>
      <ActionButton className="portal-back" type="button" aria-label="Voltar para o login" onClick={onExit}><BackIcon /></ActionButton>
      <h1 id="page-title">Criar conta</h1>
      <AccountForm onExit={onExit} exitLabel="Voltar para o login" loadOrganizations={getRegistrationOrganizations}
        organizationHint="As solicitações serão enviadas após a confirmação do contato no primeiro login."
        onSubmit={async (account, ids, signal, optionalDetails) => {
          await createPublicAccount(account, ids, signal)
          if (!signal.aborted) onCreated(optionalDetails)
        }} />
    </>
  )
}
