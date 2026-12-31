import { ActionButton, PortalInput, PortalSelect, BackIcon } from '../portalTheme'
import Fab from '@mui/material/Fab'
import Tab from '@mui/material/Tab'
import Tabs from '@mui/material/Tabs'
import AddRounded from '@mui/icons-material/AddRounded'
import CalendarMonthRounded from '@mui/icons-material/CalendarMonthRounded'
import EventAvailableRounded from '@mui/icons-material/EventAvailableRounded'
import MarkEmailUnreadRounded from '@mui/icons-material/MarkEmailUnreadRounded'
import ChevronLeftRounded from '@mui/icons-material/ChevronLeftRounded'
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded'
import { useEffect, useRef, useState } from 'react'
import { ApiError } from '../auth'
import type { CurrentUser } from '../auth'
import { getOrganizations } from '../participation'
import { calendarRequest, CalendarError, directory, editableEvent, eventList, eventPath, saveEvent } from './api'
import type { Entry, EventView, PublicEvent, Scope, Warning } from './api'
import { EventForm } from './EventForm'
import { responseLabels, TeamCard, teamLabels } from './Teams'
import { dayKey, eventTypes, formatDateTime, formatTime, monthAt, parishInstant, teams, zone } from './types'
import type { CalendarFilter, CalendarOrganization, EventDraft, Person, Team } from './types'
import { calendarEntryLabel } from './labels'
import './calendar.css'

const statusLabels = { PENDING: 'Pendente', APPROVED: 'Aprovado', CANCELLED: 'Cancelado' }
const monthFormat = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: zone })
const dateOptions = { timeZone: zone, day: '2-digit', month: 'short' } as const
const dateFormat = new Intl.DateTimeFormat('pt-BR', dateOptions)
type Panel = 'agenda' | 'pending'
const filters: Record<CalendarFilter, string> = { todos: 'Todos', 'vou-servir': 'Vou servir', 'convites-pendentes': 'Convites pendentes' }
const filterIcons = { todos: CalendarMonthRounded, 'vou-servir': EventAvailableRounded, 'convites-pendentes': MarkEmailUnreadRounded }

function WarningList({ warnings }: { warnings: Warning[] }) {
  return warnings.length > 0 && <ul className="calendar-records calendar-warnings" aria-label="Sobreposições">
    {warnings.map((warning, index) => <li key={index}>
      <strong>{warning.massInvolved ? 'Sobreposição com missa' : 'Sobreposição de horários'}</strong>
      {warning.name && <span>{warning.name}</span>}
      {warning.startsAt && warning.endsAt && <span>{formatDateTime(warning.startsAt)} – {formatDateTime(warning.endsAt)}</span>}
    </li>)}
  </ul>
}

function EventSummary({ event, showStatus }: { event: PublicEvent | EventView; showStatus: boolean }) {
  const status = 'status' in event && showStatus ? event.status : null
  const type = 'type' in event ? event.type : null
  return <>
    <div>
      <h3>{event.name}</h3>
      <p><time dateTime={event.startsAt}>{formatDateTime(event.startsAt)}</time> – {dayKey(event.startsAt) === dayKey(event.endsAt)
        ? formatTime(event.endsAt) : formatDateTime(event.endsAt)}</p>
      <p>{event.location}{event.hostName && ` · ${event.hostName}`}</p>
      {(status || type) && <p className="field-hint">{status && statusLabels[status]}{status && type && ' · '}{type && eventTypes[type]}</p>}
    </div>
  </>
}

export function CalendarPage({ token, user, filter, eventId, onFilter, onEvent, onBack, onSessionEnd }: {
  token: string | null
  user: CurrentUser | null
  filter: CalendarFilter
  eventId: string | null
  onFilter: (filter: CalendarFilter) => void
  onEvent: (id: string | null, replace?: boolean) => void
  onBack: () => void
  onSessionEnd: (message: string) => void
}) {
  const [month, setMonth] = useState(() => monthAt(dayKey(new Date())))
  const [panel, setPanel] = useState<Panel>('agenda')
  const [calendarCapabilities, setCalendarCapabilities] = useState<{ canManageSchedule: boolean; canCreateEvent: boolean } | null>(null)
  const [data, setData] = useState<(PublicEvent | EventView)[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [revision, setRevision] = useState(0)
  const [selected, setSelected] = useState<EventView | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [editSource, setEditSource] = useState<EventView | null>(null)
  const [editing, setEditing] = useState(false)
  const [editingTeam, setEditingTeam] = useState<Team | null>(null)
  const [creating, setCreating] = useState(false)
  const [organizations, setOrganizations] = useState<CalendarOrganization[]>([])
  const [people, setPeople] = useState<Person[]>([])
  const [peopleQuery, setPeopleQuery] = useState('')
  const [lookupError, setLookupError] = useState('')
  const [scope, setScope] = useState<Scope>('OCCURRENCE')
  const [history, setHistory] = useState<Entry[] | null>(null)
  const [warnings, setWarnings] = useState<Warning[]>([])
  const [confirmation, setConfirmation] = useState<{ path: string; conflicts: Warning[] } | null>(null)
  const [cancelPrompt, setCancelPrompt] = useState(false)
  const [approvalPrompt, setApprovalPrompt] = useState(false)
  const pending = useRef<AbortController | null>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const detailTitle = useRef<HTMLHeadingElement>(null)
  const actorOrgs = (user?.memberships ?? []).filter((membership) => membership.status === 'APPROVED' && membership.role === 'COORDINATOR')
  const staff = user?.parishRole === 'SUPERUSER' || user?.parishRole === 'ADMIN'
  const canCreate = calendarCapabilities?.canCreateEvent === true
  const canManageSchedule = calendarCapabilities?.canManageSchedule === true
  const range = new URLSearchParams({ from: parishInstant(month + 'T00:00'), to: parishInstant(monthAt(month, 1) + 'T00:00') }).toString()
  const proposalOrgs = staff ? organizations : organizations.filter((item) => actorOrgs.some((membership) => membership.organization.id === item.id))
  const capabilities = selected?.capabilities
  const canEdit = capabilities?.canEdit && user?.parishRole !== 'ADMIN'
  const selectedTeams = selected?.teams ?? []
  const agenda = data.filter((event) => !('teams' in event) || event.capabilities?.canViewStatus || event.status === 'APPROVED')

  useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    calendarRequest<NonNullable<typeof calendarCapabilities>>('/capabilities', token, controller.signal)
      .then((value) => { if (!controller.signal.aborted) setCalendarCapabilities(value) })
      .catch((failure) => { if (!controller.signal.aborted && failure instanceof ApiError && failure.status === 401) onSessionEnd('Entre novamente para consultar o calendário.') })
    return () => controller.abort()
  }, [token, onSessionEnd])

  useEffect(() => {
    title.current?.focus()
    return () => pending.current?.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    const operation = (panel === 'pending' ? calendarRequest<EventView[]>('/pending?' + range, token, controller.signal)
      : eventList(token, range, controller.signal, filter)).then((value) => { if (!controller.signal.aborted) setData(value) })
    operation.catch((failure) => {
      if (controller.signal.aborted) return
      if (failure instanceof ApiError && failure.status === 401 && token) onSessionEnd('Entre novamente para consultar o calendário.')
      else setError('Não foi possível carregar esta parte do calendário.')
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [token, range, panel, filter, revision, onSessionEnd])

  useEffect(() => {
    pending.current?.abort()
    pending.current = null
    setBusy(false)
    setEditSource(null)
    setSelected(null); setEditing(false); setEditingTeam(null); setHistory(null); setScope('OCCURRENCE')
    setConfirmation(null); setCancelPrompt(false); setApprovalPrompt(false); setDetailError('')
    if (!token || !eventId) { setDetailLoading(false); return }
    const controller = new AbortController()
    setDetailLoading(true)
    calendarRequest<EventView>(eventPath(eventId), token, controller.signal).then((event) => {
      if (!controller.signal.aborted) setSelected(event)
    }).catch((failure) => {
      if (controller.signal.aborted) return
      if (failure instanceof ApiError && failure.status === 401) onSessionEnd('Entre novamente para consultar este evento.')
      else if (failure instanceof ApiError && [403, 404].includes(failure.status)) setDetailError('Este evento está indisponível ou você perdeu o acesso.')
      else setDetailError('Não foi possível carregar os detalhes do evento.')
    }).finally(() => { if (!controller.signal.aborted) setDetailLoading(false) })
    return () => controller.abort()
  }, [eventId, onSessionEnd, token])

  const eventFormOpen = Boolean(token && (creating || editing))
  const needsOrganizations = eventFormOpen || selectedTeams.some((team) => team.organizationId
    || (team.area === editingTeam && team.capabilities?.canDelegate))
  useEffect(() => {
    if (!token || !needsOrganizations) return
    const controller = new AbortController()
    setLookupError('')
    getOrganizations(token, controller.signal).then((items) => {
      if (!controller.signal.aborted) setOrganizations(items)
    }).catch(() => { if (!controller.signal.aborted) setLookupError('Não foi possível carregar as organizações.') })
    return () => controller.abort()
  }, [token, needsOrganizations])

  useEffect(() => {
    if (!token || !eventFormOpen) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      directory(token, controller.signal, peopleQuery.trim()).then((items) => {
        if (!controller.signal.aborted) setPeople(items)
      }).catch(() => { if (!controller.signal.aborted) setLookupError('Não foi possível consultar o diretório de pessoas.') })
    }, 200)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [token, eventFormOpen, peopleQuery])

  useEffect(() => { if (selected || creating) detailTitle.current?.focus() }, [selected?.id, creating])

  function closeDetail() {
    if (eventId) onEvent(null)
    setSelected(null); setEditSource(null); setCreating(false); setEditing(false); setEditingTeam(null); setHistory(null)
    setWarnings([]); setConfirmation(null); setCancelPrompt(false); setApprovalPrompt(false)
    title.current?.focus()
  }

  async function handle(operation: (signal: AbortSignal) => Promise<void>) {
    if (!token || pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(true); setError(''); setNotice(''); setWarnings([])
    try {
      await operation(controller.signal)
    } catch (failure) {
      if (controller.signal.aborted) return
      if (failure instanceof ApiError && failure.status === 401) onSessionEnd('Entre novamente para continuar.')
      else if (failure instanceof CalendarError && failure.code === 'CHURCH_TIME_CONFLICT') {
        setWarnings(failure.conflicts ?? [])
        setError('O prédio da igreja já está reservado nesse intervalo.')
      } else if (failure instanceof CalendarError && failure.code === 'TEAM_INCOMPLETE') {
        setError('Confira as funções exigidas e as respostas da equipe antes de confirmar.')
      } else if (failure instanceof ApiError && failure.status === 403) setError('Sua conta não pode executar esta ação.')
      else if (failure instanceof ApiError && failure.status === 404) {
        closeDetail(); setError('Este evento não está mais disponível.')
      } else if (failure instanceof ApiError && failure.status === 400) setError('Confira os dados e as regras da escala para este evento.')
      else if (failure instanceof ApiError && failure.status === 409) setError('A ação conflita com o estado atual. Atualize o evento.')
      else setError('Não foi possível concluir a ação.')
    } finally {
      if (pending.current === controller) {
        pending.current = null
        if (!controller.signal.aborted) setBusy(false)
      }
    }
  }

  function selectEvent(id: string) {
    void handle(async (signal) => {
      const event = await calendarRequest<EventView>(eventPath(id), token, signal)
      if (signal.aborted) return
      setSelected(event); setEditingTeam(null); setHistory(null); setScope('OCCURRENCE'); setConfirmation(null); setApprovalPrompt(false); setCancelPrompt(false)
    })
  }

  async function changeEvent(path: string, body?: unknown) {
    if (!selected) return
    const id = selected.id
    await handle(async (signal) => {
      try {
        await calendarRequest(path, token, signal, 'PUT', body)
      } catch (failure) {
        if (failure instanceof CalendarError && failure.code === 'PERSONAL_TIME_CONFLICT' && failure.conflicts?.length
          && (path.endsWith('/response') || path.endsWith('/attendance'))) {
          if (!signal.aborted) setConfirmation({ path, conflicts: failure.conflicts })
          return
        }
        throw failure
      }
      if (signal.aborted) return
      const updated = await calendarRequest<EventView>(eventPath(id), token, signal)
      if (signal.aborted) return
      setSelected(updated); setConfirmation(null); setCancelPrompt(false); setApprovalPrompt(false); setHistory(null)
      if (path.endsWith('/confirmation')) setEditingTeam(null)
      setRevision((value) => value + 1)
      setNotice('Evento atualizado.')
    })
  }

  function respond(path: string, accepted: boolean) {
    if (!selected) return
    void (async () => {
      if (!accepted) return changeEvent(path, { accepted: false, acknowledgeConflict: false })
      let confirmed = false
      await handle(async (signal) => {
        const conflicts = await calendarRequest<Warning[]>(eventPath(selected.id) + '/conflicts', token, signal)
        if (signal.aborted) return
        if (conflicts.length) setConfirmation({ path, conflicts })
        else confirmed = true
      })
      if (confirmed) await changeEvent(path, { accepted: true, acknowledgeConflict: false })
    })()
  }

  function submit(draft: EventDraft) {
    if (!token) return
    void handle(async (signal) => {
      const updates = await saveEvent(draft, token, signal, editing ? selected ?? undefined : undefined, scope)
      if (signal.aborted) return
      const updated = updates.find((item) => item.id === selected?.id) ?? updates[0]
      setEditing(false); setEditSource(null); setCreating(false)
      if (editing) setSelected(updated ?? null)
      else if (updated) onEvent(updated.id)
      setRevision((value) => value + 1)
      setNotice(editing ? 'Alterações salvas.' : 'Evento registrado. Confira a situação da aprovação.')
    })
  }

  const eventRoute = selected ? eventPath(selected.id) : ''
  const initial: EventDraft | undefined = editing && editSource ? {
    name: editSource.name, type: editSource.type ?? 'OTHER', startsAt: editSource.startsAt, endsAt: editSource.endsAt,
    location: editSource.location, usesChurchBuilding: Boolean(editSource.churchBuilding), visibility: editSource.visibility ?? 'PUBLIC',
    responseDeadline: editSource.responseDeadline ?? undefined, organizationId: editSource.organizationId,
    requiredTeams: editSource.requiredAreas ?? [], leaderUserId: editSource.host?.userId,
    guestName: editSource.host?.guestName, transport: editSource.transport,
  } : undefined

  return <div className="calendar">
    <div className="calendar-heading">
      {(eventId || creating || editing) && <ActionButton className="portal-back" type="button" aria-label={editing ? 'Voltar para os detalhes' : 'Voltar para o calendário'}
        disabled={busy} onClick={() => editing ? setEditing(false) : closeDetail()}><BackIcon /></ActionButton>}
      {!token && eventId && <ActionButton className="secondary calendar-sign-in" type="button" onClick={onBack}>Entrar pelo perfil</ActionButton>}
      <h1 id="page-title" ref={title} tabIndex={-1}>Calendário</h1>
    </div>
    {error && <p className="feedback" role="alert">{error}</p>}
    {notice && <p className="feedback success" role="status">{notice}</p>}
    {detailLoading && <p className="calendar-message" role="status">Carregando detalhes…</p>}
    {detailError && <p className="feedback" role="alert">{detailError}</p>}
    {!token && eventId && <p className="feedback" role="status">Entre pelo Perfil para consultar esta ocorrência.</p>}
    <WarningList warnings={warnings} />

    {token && (creating || selected) ? <section className="management-card calendar-detail">
      <h2 ref={detailTitle} tabIndex={-1}>{creating ? (staff ? 'Criar evento' : 'Solicitar data') : editing ? 'Editar evento' : selected?.name}</h2>
      {needsOrganizations && lookupError && <p className="feedback" role="status">{lookupError}</p>}
      {eventFormOpen && (
        <label className="calendar-directory">Buscar pessoa no diretório
          <PortalInput type="search" value={peopleQuery} onChange={(event) => setPeopleQuery(event.target.value)} />
        </label>
      )}
      {selected?.seriesId && (editing || canEdit || capabilities?.canApprove || capabilities?.canCancel) &&
        <label>Aplicar a<PortalSelect value={scope} disabled={busy} onChange={(event) => setScope(event.target.value as Scope)}>
          <option value="OCCURRENCE">Somente esta ocorrência</option><option value="SERIES">Toda a série</option>
        </PortalSelect></label>}
      {creating || editing ? <EventForm initial={initial} organizations={proposalOrgs} people={people} busy={busy} requireOrganization={!staff}
        onSave={submit} onCancel={() => creating ? closeDetail() : setEditing(false)} />
        : selected && <>
          <dl className="calendar-details">
            <dt>Quando</dt><dd>{formatDateTime(selected.startsAt)} – {formatDateTime(selected.endsAt)}</dd>
            <dt>Local</dt><dd>{selected.location}</dd>
            {selected.hostName && <><dt>Celebrante</dt><dd>{selected.hostName}</dd></>}
            {capabilities?.canViewStatus && <><dt>Situação</dt><dd>{statusLabels[selected.status]}</dd></>}
            {typeof selected.attendance === 'string' && <>
              <dt>Minha presença</dt><dd>{responseLabels[selected.attendance]}</dd>
            </>}
            {selected.responseDeadline && <><dt>Prazo das equipes</dt><dd>{formatDateTime(selected.responseDeadline)}</dd></>}
            {selected.transport && <><dt>Transporte</dt><dd>{selected.transport.driver} · Partida {formatDateTime(selected.transport.departureAt)} · Retorno {formatDateTime(selected.transport.returnAt)}</dd></>}
          </dl>
          <WarningList warnings={selected.warnings ?? []} />
          <div className="calendar-actions">
            <ActionButton className="secondary" type="button" disabled={busy} onClick={closeDetail}>Voltar à lista</ActionButton>
            <ActionButton className="secondary" type="button" disabled={busy} onClick={() => selectEvent(selected.id)}>Atualizar</ActionButton>
            {canEdit && <ActionButton className="secondary" type="button" disabled={busy} onClick={() => void handle(async (signal) => {
              const draft = await editableEvent(selected.id, token, signal)
              if (!signal.aborted) { setEditSource(draft); setEditingTeam(null); setEditing(true) }
            })}>Editar</ActionButton>}
            {capabilities?.canApprove && <ActionButton className="primary" type="button" disabled={busy}
              onClick={() => user?.parishRole === 'ADMIN' ? setApprovalPrompt(true)
                : void changeEvent(`${eventRoute}/approval?scope=${scope}`)}>
              {user?.parishRole === 'ADMIN' ? 'Registrar autorização do padre' : 'Aprovar'}</ActionButton>}
            {capabilities?.canCancel && <ActionButton className="secondary danger-text" type="button" disabled={busy} onClick={() => setCancelPrompt(true)}>Cancelar evento</ActionButton>}
            {capabilities?.canViewHistory && <ActionButton className="secondary" type="button" disabled={busy} onClick={() => void handle(async (signal) => {
              const value = await calendarRequest<Entry[]>(eventRoute + '/history', token, signal)
              if (!signal.aborted) setHistory(value)
            })}>Ver histórico</ActionButton>}
          </div>
          {approvalPrompt && <section className="calendar-box">
            <p>Confirme que o padre autorizou {scope === 'SERIES' ? 'toda a série' : 'esta ocorrência'}.</p>
            <div className="calendar-actions">
              <ActionButton className="primary" type="button" disabled={busy} onClick={() => void changeEvent(`${eventRoute}/approval?scope=${scope}`)}>Registrar aprovação</ActionButton>
              <ActionButton className="secondary" type="button" disabled={busy} onClick={() => setApprovalPrompt(false)}>Voltar</ActionButton>
            </div>
          </section>}
          {cancelPrompt && <section className="calendar-box">
            <p>Confirma o cancelamento {scope === 'SERIES' ? 'de toda a série' : 'desta ocorrência'}?</p>
            <div className="calendar-actions"><ActionButton className="secondary" type="button" disabled={busy} onClick={() => setCancelPrompt(false)}>Manter evento</ActionButton>
              <ActionButton className="primary danger" type="button" disabled={busy}
                onClick={() => void changeEvent(`${eventRoute}/cancellation?scope=${scope}`)}>Confirmar cancelamento</ActionButton></div>
          </section>}
          {capabilities?.canRespondAttendance && selected.attendance === 'PENDING' && <div className="calendar-actions">
            <ActionButton className="secondary" type="button" disabled={busy} onClick={() => respond(eventRoute + '/attendance', true)}>Vou comparecer</ActionButton>
            <ActionButton className="secondary" type="button" disabled={busy} onClick={() => respond(eventRoute + '/attendance', false)}>Não vou comparecer</ActionButton>
          </div>}
          {confirmation && <section className="calendar-box">
            <h3>Confira os conflitos antes de responder</h3><WarningList warnings={confirmation.conflicts} />
            <div className="calendar-actions"><ActionButton className="primary" type="button" disabled={busy}
              onClick={() => void changeEvent(confirmation.path, { accepted: true, acknowledgeConflict: true })}>Confirmar mesmo assim</ActionButton>
              <ActionButton className="secondary" type="button" disabled={busy} onClick={() => setConfirmation(null)}>Voltar</ActionButton></div>
          </section>}
          {selectedTeams.length > 0 && <section className="calendar-team-list">
            <h3>Equipes</h3>
            {selectedTeams.map((team) => <TeamCard key={`${selected.id}-${team.area}-${revision}`} team={team} busy={busy}
              organizations={organizations} token={token} eventId={selected.id} userId={user?.id} onSessionEnd={onSessionEnd}
              editing={editingTeam === team.area} onToggleEdit={() => { setLookupError(''); setEditingTeam(editingTeam === team.area ? null : team.area) }}
              onChange={(action, body) => void changeEvent(`${eventRoute}/teams/${team.area}/${action}`, body)}
              onRespond={(accepted) => respond(`${eventRoute}/teams/${team.area}/response`, accepted)} />)}
          </section>}
          {history && <><h3>Histórico</h3><Entries entries={history} empty="Nenhum registro disponível." /></>}
        </>}
    </section> : <>
      {token && canManageSchedule && <div className="calendar-actions calendar-nav" aria-label="Seções do calendário">
          <ActionButton className="secondary" type="button" aria-pressed={panel === 'agenda'} onClick={() => setPanel('agenda')}>Agenda</ActionButton>
          <ActionButton className="secondary" type="button" aria-pressed={panel === 'pending'} onClick={() => setPanel('pending')}>Pendências</ActionButton>
      </div>}
      {token && canCreate && <Fab className="calendar-fab" size="small" color="primary" type="button" aria-label={staff ? 'Novo evento' : 'Solicitar data'}
        onClick={() => { setScope('OCCURRENCE'); setCreating(true); setError('') }}><AddRounded /></Fab>}
      {token && panel === 'agenda' && <div className="calendar-filters">
        <Tabs value={filter} variant="fullWidth" aria-label="Filtrar agenda" onChange={(_, value: CalendarFilter) => onFilter(value)}>
          {(Object.keys(filters) as CalendarFilter[]).map((value) => {
            const Icon = filterIcons[value]
            return <Tab key={value} value={value} id={`calendar-filter-${value}`} aria-controls="calendar-filter-results"
              aria-label={filters[value]} icon={<Icon />} />
          })}
        </Tabs>
        <p className="calendar-filter-title" aria-live="polite">{filters[filter]}</p>
      </div>}
      <div id="calendar-filter-results" role={token && panel === 'agenda' ? 'tabpanel' : undefined}
        aria-labelledby={token && panel === 'agenda' ? `calendar-filter-${filter}` : undefined}>
      <div className="calendar-month">
        <ActionButton className="secondary" aria-label="Mês anterior" type="button" onClick={() => setMonth(monthAt(month, -1))}><ChevronLeftRounded /></ActionButton>
        <h2 aria-live="polite">{monthFormat.format(new Date(month + 'T12:00:00-03:00')).replace(/^./u, (letter) => letter.toLocaleUpperCase('pt-BR'))}</h2>
        <ActionButton className="secondary" aria-label="Próximo mês" type="button" onClick={() => setMonth(monthAt(month, 1))}><ChevronRightRounded /></ActionButton>
      </div>
      {loading ? <p className="calendar-message" role="status">Carregando…</p> : error ? <ActionButton className="secondary calendar-retry" type="button" onClick={() => setRevision((value) => value + 1)}>Tentar novamente</ActionButton>
        : agenda.length === 0 ? <p className="description calendar-message">Nenhum {panel === 'pending' ? 'item pendente' : 'evento'} neste mês.</p>
            : <ul className="calendar-records calendar-agenda">{agenda.sort((a, b) => a.startsAt.localeCompare(b.startsAt)).map((event) => <li key={event.id}>
              <time dateTime={event.startsAt} className="calendar-day">{dateFormat.format(new Date(event.startsAt))}</time>
              <EventSummary event={event} showStatus={'teams' in event && event.capabilities?.canViewStatus === true} />
              {panel === 'pending' && 'teams' in event && <div className="calendar-pending-teams">
                {event.teams.map((team) => {
                  const assignments = team.assignments ?? []
                  const answered = assignments.filter(({ response }) => response === 'ACCEPTED' || response === 'DECLINED').length
                  return <p key={team.area}>
                    {teams[team.area]} · {teamLabels[team.status]}
                    {assignments.length > 0 && ` · ${answered}/${assignments.length} com resposta`}
                  </p>
                })}
                {event.responseDeadline && <p>Prazo das equipes <time dateTime={event.responseDeadline}>{formatDateTime(event.responseDeadline)}</time></p>}
              </div>}
              {token && <ActionButton type="button" className="secondary" disabled={busy} aria-label={`Ver detalhes de ${event.name}`}
                onClick={() => onEvent(event.id)}>Ver detalhes</ActionButton>}
            </li>)}</ul>}
      </div>
    </>}
  </div>
}

function Entries({ entries, empty }: { entries: Entry[]; empty: string }) {
  return entries.length === 0 ? <p className="description calendar-message">{empty}</p>
    : <ul className="calendar-records">{entries.map((item, i) => <li key={item.id ?? i}>
      <strong>{item.eventName ?? item.message ?? calendarEntryLabel(item.action ?? item.type ?? '')}</strong>
      {item.eventName && <p>{item.message ?? calendarEntryLabel(item.type ?? '')}</p>}
      {item.changes && <span>{item.changes.replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g, formatDateTime)}</span>}
      {item.actorName && <span>{item.actorName}</span>}
      {item.responseDeadline && <span>Prazo da equipe <time dateTime={item.responseDeadline}>{formatDateTime(item.responseDeadline)}</time></span>}
      {(item.createdAt ?? item.at) && <time>{formatDateTime((item.createdAt ?? item.at)!)}</time>}
    </li>)}</ul>
}
