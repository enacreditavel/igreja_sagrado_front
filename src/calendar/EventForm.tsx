import { ActionButton, PortalInput, PortalSelect } from '../portalTheme'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { eventTypes, localInput, parishInstant, teams } from './types'
import type { CalendarOrganization, EventDraft, Person, Team } from './types'
import { organizationType } from '../participation'

export function EventForm({ initial, organizations, people, busy, requireOrganization, onSave, onCancel }: {
  initial?: EventDraft
  organizations: CalendarOrganization[]
  people: Person[]
  busy: boolean
  requireOrganization: boolean
  onSave: (draft: EventDraft) => void
  onCancel: () => void
}) {
  const [visibility, setVisibility] = useState(initial?.visibility ?? 'PUBLIC')
  const [organizationId, setOrganizationId] = useState(initial?.organizationId ?? '')
  const [building, setBuilding] = useState(initial?.usesChurchBuilding ?? true)
  const [transport, setTransport] = useState(Boolean(initial?.transport))
  const [leader, setLeader] = useState(initial?.leaderUserId ? 'person' : initial?.guestName ? 'guest' : '')
  const [recurring, setRecurring] = useState(Boolean(initial?.recurrence))
  const [duration, setDuration] = useState(false)
  const [error, setError] = useState('')
  const movement = organizations.some((item) => item.id === organizationId && item.type === 'MOVEMENT')
  const inputDate = (value?: string) => value ? localInput(value) : ''

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const value = (name: string) => String(data.get(name) ?? '').trim()
    const startsAt = parishInstant(value('startsAt'))
    const endsAt = duration
      ? new Date(Date.parse(startsAt) + Number(value('minutes')) * 60_000).toISOString()
      : parishInstant(value('endsAt'))
    const responseDeadline = value('responseDeadline') ? parishInstant(value('responseDeadline')) : undefined
    if (!value('name') || !value('location') || endsAt <= startsAt || (responseDeadline && responseDeadline >= startsAt)) {
      setError('Confira o nome, o local, o intervalo e o prazo. O prazo da equipe deve anteceder o início.')
      return
    }
    if (visibility === 'PRIVATE' && !movement) {
      setError('Selecione um movimento para o evento privado.')
      return
    }
    const trip = !building && transport ? {
      driver: value('driver'), departureAt: parishInstant(value('departureAt')), returnAt: parishInstant(value('returnAt')),
    } : undefined
    if (trip && (!trip.driver || trip.departureAt > startsAt || trip.returnAt < endsAt)) {
      setError('Informe o motorista, uma partida até o início e um retorno após o término do evento.')
      return
    }
    if (recurring && value('until') < value('startsAt').slice(0, 10)) {
      setError('O último dia da série deve ser igual ou posterior ao primeiro.')
      return
    }
    setError('')
    onSave({
      name: value('name'), type: value('type') as EventDraft['type'], startsAt, endsAt,
      location: value('location'), usesChurchBuilding: building, visibility,
      organizationId: organizationId || undefined, responseDeadline,
      requiredTeams: data.getAll('teams') as Team[],
      leaderUserId: leader === 'person' ? value('leaderUserId') : undefined,
      guestName: leader === 'guest' ? value('guestName') : undefined,
      transport: trip,
      recurrence: !initial && recurring ? { until: value('until') } : undefined,
    })
  }

  return <form onSubmit={submit}>
    <fieldset disabled={busy} className="calendar-fields">
      <label>Nome<PortalInput name="name" required maxLength={255} defaultValue={initial?.name} /></label>
      <label>Tipo<PortalSelect name="type" defaultValue={initial?.type ?? 'MASS'}>
        {Object.entries(eventTypes).map(([id, text]) => <option key={id} value={id}>{text}</option>)}
      </PortalSelect></label>
      <label>Início<PortalInput type="datetime-local" name="startsAt" required defaultValue={inputDate(initial?.startsAt)} /></label>
      <label>Informar<PortalSelect value={duration ? 'duration' : 'end'} onChange={(event) => setDuration(event.target.value === 'duration')}>
        <option value="end">Data e hora de término</option><option value="duration">Duração em minutos</option>
      </PortalSelect></label>
      {duration ? <label>Duração em minutos<PortalInput name="minutes" type="number" min={1} required /></label>
        : <label>Término<PortalInput name="endsAt" type="datetime-local" required defaultValue={inputDate(initial?.endsAt)} /></label>}
      <label>Local<PortalInput name="location" required maxLength={255} defaultValue={initial?.location} /></label>
      <label>Organização<PortalSelect value={organizationId} required={requireOrganization} onChange={(event) => setOrganizationId(event.target.value)}>
        <option value="">{requireOrganization ? 'Selecione uma organização' : 'Sem organização'}</option>
        {organizations.map((item) => <option key={item.id} value={item.id}>{item.name} · {organizationType(item.type)}</option>)}
      </PortalSelect></label>
      <label>Visibilidade<PortalSelect value={visibility} onChange={(event) => setVisibility(event.target.value as EventDraft['visibility'])}>
        <option value="PUBLIC">Público após aprovação</option><option value="PRIVATE">Privado do movimento</option>
      </PortalSelect></label>
      <label>Celebrante, palestrante ou condutor<PortalSelect value={leader} onChange={(event) => setLeader(event.target.value)}>
        <option value="">Não informado</option><option value="person">Usuário cadastrado</option>
        <option value="guest">Convidado</option>
      </PortalSelect></label>
      {leader === 'person' && <label>Usuário<PortalSelect name="leaderUserId" defaultValue={initial?.leaderUserId ?? ''} required>
        <option value="">Selecione</option>
        {initial?.leaderUserId && !people.some(({ id }) => id === initial.leaderUserId) && <option value={initial.leaderUserId}>Usuário atual</option>}
        {people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
      </PortalSelect></label>}
      {leader === 'guest' && <label>Nome do convidado<PortalInput name="guestName" defaultValue={initial?.guestName} required maxLength={255} /></label>}
      <label className="choice"><PortalInput type="checkbox" checked={building} onChange={(e) => setBuilding(e.target.checked)} /> Usa o prédio da igreja</label>
      {!building && <label className="choice"><PortalInput type="checkbox" checked={transport} onChange={(e) => setTransport(e.target.checked)} /> Transporte coletivo</label>}
      {!building && transport && <>
        <label>Motorista<PortalInput name="driver" defaultValue={initial?.transport?.driver} required /></label>
        <label>Partida<PortalInput name="departureAt" type="datetime-local" defaultValue={inputDate(initial?.transport?.departureAt)} required /></label>
        <label>Retorno<PortalInput name="returnAt" type="datetime-local" defaultValue={inputDate(initial?.transport?.returnAt)} required /></label>
      </>}
      <fieldset className="calendar-choices"><legend>Equipes necessárias</legend>
        {Object.entries(teams).map(([id, text]) => <label className="choice" key={id}>
          <PortalInput name="teams" type="checkbox" value={id} defaultChecked={initial?.requiredTeams.includes(id as Team)} />{text}
        </label>)}
      </fieldset>
      <label>Prazo das equipes (opcional)<PortalInput name="responseDeadline" type="datetime-local" defaultValue={inputDate(initial?.responseDeadline)} /></label>
      {!initial && <label className="choice"><PortalInput type="checkbox" checked={recurring} onChange={(e) => setRecurring(e.target.checked)} /> Série recorrente</label>}
      {recurring && !initial && <>
        <p className="field-hint">Repetição semanal no mesmo horário.</p>
        <label>Até<PortalInput name="until" type="date" required /></label>
      </>}
    </fieldset>
    {error && <p className="feedback" role="alert">{error}</p>}
    <div className="calendar-actions"><ActionButton className="primary" disabled={busy}>Salvar evento</ActionButton>
      <ActionButton className="secondary" type="button" onClick={onCancel} disabled={busy}>Voltar</ActionButton></div>
  </form>
}
