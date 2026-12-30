import { ActionButton, PortalInput, PortalSelect } from '../portalTheme'
import EditRounded from '@mui/icons-material/EditRounded'
import CloseRounded from '@mui/icons-material/CloseRounded'
import { useEffect, useState } from 'react'
import { ApiError } from '../auth'
import { teamDirectory } from './api'
import type { Assignment, EventTeam } from './api'
import { teams } from './types'
import type { CalendarOrganization, Person } from './types'

export const responseLabels = { PENDING: 'Pendente', ACCEPTED: 'Aceito', DECLINED: 'Recusado' }
export const teamLabels = { PENDING: 'Pendente', ASSIGNED: 'Indicada', CONFIRMED: 'Confirmada' }
const roles = {
  READER: 'Leitura', COMMENTARY_PRAYERS: 'Comentários e preces', PSALMIST: 'Salmista',
  SINGER: 'Canto', INSTRUMENTALIST: 'Instrumento', SOUND_OPERATOR: 'Operação de som',
  EUCHARISTIC_MINISTER: 'Ministro da Eucaristia',
}
const allowedRoles = {
  LITURGY: ['READER', 'COMMENTARY_PRAYERS'],
  MUSIC: ['PSALMIST', 'SINGER', 'INSTRUMENTALIST', 'SOUND_OPERATOR'],
  EUCHARIST: ['EUCHARISTIC_MINISTER'],
} as const

type TeamEditorProps = {
  team: EventTeam
  busy: boolean
  organizations: CalendarOrganization[]
  eventId: string
  token: string
  onSessionEnd: (message: string) => void
  onChange: (action: string, body?: unknown) => void
}

function AssignmentList({ assignments, onRemove, busy }: {
  assignments: Assignment[]
  onRemove?: (index: number) => void
  busy?: boolean
}) {
  return assignments.length > 0 && <ul className="calendar-records">
    {assignments.map((item, index) => <li key={`${item.userId}-${item.role}`}>
      <span>{item.name ?? item.userName ?? 'Integrante'} · {roles[item.role as keyof typeof roles] ?? item.role}
        {item.response && ` · ${responseLabels[item.response]}`}</span>
      {onRemove && <ActionButton type="button" className="secondary" disabled={busy} onClick={() => onRemove(index)}>Remover</ActionButton>}
    </li>)}
  </ul>
}

export function TeamCard({ userId, editing, onToggleEdit, onRespond, ...editor }: TeamEditorProps & {
  userId?: string
  editing: boolean
  onToggleEdit: () => void
  onRespond: (accepted: boolean) => void
}) {
  const { team, busy, organizations } = editor
  const { canAssign, canDelegate, canConfirm, canRespond } = team.capabilities ?? {}
  const canEdit = canAssign || canDelegate || canConfirm
  const editorOpen = canEdit && editing
  const myAssignments = team.assignments?.filter((item) => item.userId === userId) ?? []
  const canAnswer = canRespond && myAssignments.some((item) => item.response === 'PENDING')
  const responses = [...new Set(myAssignments.flatMap(({ response }) =>
    response && response !== 'PENDING' ? [responseLabels[response]] : []))]
  const organizationName = organizations.find((item) => item.id === team.organizationId)?.name

  return <section className="management-card calendar-team">
    <div className="calendar-team-heading">
      <h3>{teams[team.area]} · {teamLabels[team.status]}</h3>
      {canEdit && <ActionButton type="button" className="secondary calendar-team-edit" aria-expanded={Boolean(editorOpen)}
        aria-label={`${editorOpen ? 'Fechar edição de' : 'Editar equipe de'} ${teams[team.area]}`} disabled={busy}
        onClick={onToggleEdit}>
        {editorOpen ? <CloseRounded fontSize="small" /> : <EditRounded fontSize="small" />}
      </ActionButton>}
    </div>
    {team.organizationId && <p>Organização responsável {organizationName ?? 'designada'}</p>}
    {(!editorOpen || !canAssign) && <AssignmentList assignments={team.assignments ?? []} />}
    {editorOpen && <TeamEditor {...editor} />}
    {responses.length > 0 && <p>{responses.length === 1 ? 'Minha resposta' : 'Minhas respostas'} <strong>{responses.join(' · ')}</strong></p>}
    {canAnswer && <div className="calendar-actions">
      <ActionButton type="button" className="secondary" disabled={busy} onClick={() => onRespond(true)}>Posso servir</ActionButton>
      <ActionButton type="button" className="secondary" disabled={busy} onClick={() => onRespond(false)}>Não posso servir</ActionButton>
    </div>}
  </section>
}

function TeamEditor({ team, busy, organizations, eventId, token, onSessionEnd, onChange }: TeamEditorProps) {
  const { canAssign, canDelegate, canConfirm } = team.capabilities ?? {}
  const [organization, setOrganization] = useState(team.organizationId ?? '')
  const [assignments, setAssignments] = useState<Assignment[]>(team.assignments ?? [])
  const [person, setPerson] = useState('')
  const [role, setRole] = useState<string>(allowedRoles[team.area][0])
  const [people, setPeople] = useState<Person[]>([])
  const [filterAvailable, setFilterAvailable] = useState(false)
  const [filter, setFilter] = useState('')
  const [loading, setLoading] = useState(Boolean(canAssign))
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const query = filter.trim()
  const orgs = organizations.filter((item) => (team.area !== 'EUCHARIST' && item.type === 'MOVEMENT')
    || (team.area === 'MUSIC' && item.type === 'MUSIC_GROUP'))
  const candidate = people.find((item) => item.id === person)
  const savedAssignments = team.assignments ?? []
  const assignmentsChanged = savedAssignments.length !== assignments.length || assignments.some((item, index) =>
    item.userId !== savedAssignments[index]?.userId || item.role !== savedAssignments[index]?.role)

  useEffect(() => {
    if (!canAssign) return
    const controller = new AbortController()
    setLoading(true)
    setError('')
    const timer = window.setTimeout(() => {
      teamDirectory(eventId, team.area, token, controller.signal, query).then((items) => {
        if (controller.signal.aborted) return
        setPeople(items)
        if (items.length >= 50) setFilterAvailable(true)
      }).catch((failure) => {
        if (controller.signal.aborted) return
        if (failure instanceof ApiError && failure.status === 401) onSessionEnd('Entre novamente para editar a escala.')
        else setError('Não foi possível carregar os integrantes elegíveis desta equipe.')
      }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    }, query ? 200 : 0)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [attempt, canAssign, eventId, team.area, token, onSessionEnd, query])

  return <div className="calendar-team-editor">
    {canDelegate && <form onSubmit={(event) => {
      event.preventDefault()
      onChange('delegation', { organizationId: organization || null })
    }}>
      <label>Organização responsável<PortalSelect value={organization} onChange={(event) => setOrganization(event.target.value)} disabled={busy}>
        <option value="">Indicação direta</option>{orgs.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </PortalSelect></label>
      <ActionButton className="secondary" disabled={busy || organization === (team.organizationId ?? '')}>Salvar responsável</ActionButton>
    </form>}

    {canAssign && <>
      <AssignmentList assignments={assignments} busy={busy} onRemove={(index) => setAssignments(assignments.filter((_, i) => i !== index))} />
      {loading && <p role="status">Carregando integrantes…</p>}
      {error && <div className="calendar-actions">
        <p role="alert">{error}</p>
        <ActionButton type="button" className="secondary" disabled={busy} onClick={() => setAttempt((value) => value + 1)}>Tentar novamente</ActionButton>
      </div>}
      {!loading && !error && people.length === 0 && <p>{query
        ? 'Nenhum integrante da equipe corresponde ao filtro.'
        : 'Não há integrantes ativos para indicar nesta equipe.'}</p>}
      <div className="calendar-fields">
        {filterAvailable && <label>Filtrar integrantes da equipe<PortalInput type="search" value={filter} disabled={busy}
          onChange={(event) => {
            setPerson('')
            if (event.target.value.trim() !== query) setLoading(true)
            setFilter(event.target.value)
          }} /></label>}
        <label>Integrante<PortalSelect value={person} onChange={(e) => setPerson(e.target.value)} disabled={busy || loading || Boolean(error) || people.length === 0}>
          <option value="">Selecione</option>{people.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </PortalSelect></label>
        <label>Função<PortalSelect value={role} onChange={(e) => setRole(e.target.value)} disabled={busy}>
          {allowedRoles[team.area].map((item) => <option key={item} value={item}>{roles[item]}</option>)}
        </PortalSelect></label>
      </div>
      <div className="calendar-actions">
        <ActionButton type="button" className="secondary" disabled={busy || loading || Boolean(error) || !candidate || assignments.some((item) => item.userId === person && item.role === role)}
          onClick={() => {
            if (!candidate) return
            setAssignments([...assignments, { userId: candidate.id, name: candidate.name, role }])
            setPerson('')
          }}>Adicionar indicação</ActionButton>
        <ActionButton type="button" className="secondary" disabled={busy || !assignmentsChanged}
          onClick={() => onChange('assignments', { assignments: assignments.map(({ userId, role }) => ({ userId, role })) })}>Salvar indicações</ActionButton>
      </div>
    </>}
    {canConfirm && <div className="calendar-actions">
      <ActionButton type="button" className="primary" disabled={busy || assignmentsChanged} onClick={() => onChange('confirmation')}>Confirmar equipe</ActionButton>
    </div>}
  </div>
}
