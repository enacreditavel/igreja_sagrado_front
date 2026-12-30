import { teams } from './types'
import type { Team } from './types'

const entryLabels: Record<string, string> = {
  CREATED: 'Evento criado', UPDATED: 'Evento alterado', APPROVED: 'Evento aprovado', CANCELLED: 'Evento cancelado',
  SECRETARY_APPROVED: 'Aprovação registrada pela secretaria', ATTENDANCE_REQUESTED: 'Convite para comparecer',
  ATTENDANCE_RESPONDED: 'Resposta de comparecimento', EVENT_CHANGED: 'Evento alterado', EVENT_CANCELLED: 'Evento cancelado',
  EVENT_PUBLISHED: 'Novo evento no calendário', SCHEDULE_CONFIRMED: 'Escala confirmada', TEAM_DELEGATED: 'Equipe delegada',
  TEAM_ASSIGNED: 'Indicações atualizadas', TEAM_CONFIRMED: 'Equipe confirmada',
}
const teamEntryLabels: Record<string, string> = {
  TEAM_REQUIRED: 'Equipe solicitada', TEAM_DELEGATED: 'Equipe delegada', SERVICE_REQUESTED: 'Convite para servir',
  SERVICE_RESPONDED: 'Resposta à escala', SERVICE_REMOVED: 'Indicação retirada', TEAM_DEADLINE: 'Lembrete de prazo',
}

export function calendarEntryLabel(type: string) {
  const team = (Object.keys(teams) as Team[]).find((area) => type.endsWith('_' + area))
  if (!team) return entryLabels[type] ?? 'Atualização do calendário'
  return `${teamEntryLabels[type.slice(0, -team.length - 1)] ?? 'Atualização da escala'} · ${teams[team]}`
}
