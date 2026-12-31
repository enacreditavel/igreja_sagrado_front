export const homePath = '/'
const timeZone = 'America/Sao_Paulo'
const dateParts = new Intl.DateTimeFormat('pt-BR', { timeZone, day: '2-digit', month: '2-digit', year: 'numeric' })
const dateLabel = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', dateStyle: 'full' })

export function todayInBrasilia() {
  const parts = Object.fromEntries(dateParts.formatToParts(new Date()).map(({ type, value }) => [type, value]))
  return `${parts.year}-${parts.month}-${parts.day}`
}

export function validLiturgyDate(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false
  const date = new Date(value + 'T00:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function liturgyUrl(date: string) {
  return `${homePath}?data=${encodeURIComponent(date)}`
}

export function adjacentLiturgyDate(date: string, offset: -1 | 1) {
  const day = new Date(date + 'T00:00:00Z')
  day.setUTCDate(day.getUTCDate() + offset)
  const value = day.toISOString().split('T')[0]
  return validLiturgyDate(value) ? value : null
}

export function liturgyDateLabel(date: string) {
  return dateLabel.format(new Date(date + 'T00:00:00Z'))
}

export type ReadingOption = { referencia?: string | null; titulo?: string | null; refrao?: string | null; texto: string }
export type Reading = { ordem: number; tipo: string; rotulo: string; opcoes: ReadingOption[] }
export type Celebration = { id: string; liturgia: string; cor: string; principal: boolean; leituras: Reading[] }
export type LiturgyDay = { data: string; celebracoes: Celebration[] }

export async function loadLiturgy(date: string, signal: AbortSignal): Promise<LiturgyDay> {
  const response = await fetch(`/api/liturgia-diaria?data=${encodeURIComponent(date)}`, {
    signal, headers: { Accept: 'application/json' }, cache: 'no-store',
  })
  if (response.status === 400) throw new Error('A data informada é inválida.')
  if (!response.ok) throw new Error('A liturgia desta data está indisponível.')
  const day: LiturgyDay = await response.json()
  const [year, month, dayOfMonth] = date.split('-')
  if (day?.data !== `${dayOfMonth}/${month}/${year}` || !Array.isArray(day.celebracoes) || day.celebracoes.length === 0
    || day.celebracoes.some((celebration) => !celebration?.id || !celebration.liturgia
      || !Array.isArray(celebration.leituras) || celebration.leituras.some((reading) =>
        !reading?.rotulo || !Array.isArray(reading.opcoes) || reading.opcoes.some((option) => typeof option?.texto !== 'string')))) {
    throw new Error('A liturgia desta data está indisponível.')
  }
  return day
}
