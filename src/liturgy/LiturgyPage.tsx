import { useEffect, useState } from 'react'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import LinearProgress from '@mui/material/LinearProgress'
import Tab from '@mui/material/Tab'
import Tabs from '@mui/material/Tabs'
import MenuBookRounded from '@mui/icons-material/MenuBookRounded'
import ChevronLeftRounded from '@mui/icons-material/ChevronLeftRounded'
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded'
import { PortalInput, PortalSelect } from '../portalTheme'
import { adjacentLiturgyDate, liturgyDateLabel, liturgyUrl, loadLiturgy, todayInBrasilia, validLiturgyDate } from './liturgy'
import type { Celebration, LiturgyDay, ReadingOption } from './liturgy'
import type { Navigate } from '../PortalNavigation'
import './liturgy.css'

const sizeKey = 'igreja.liturgy.text-size'
const minSize = 15
const maxSize = 28
const initialSize = 18

function preferredSize() {
  try {
    const saved = Number(window.localStorage.getItem(sizeKey))
    return Number.isInteger(saved) && saved >= minSize && saved <= maxSize ? saved : initialSize
  } catch { return initialSize }
}

function optionLabel(option: ReadingOption, index: number) {
  const label = option.referencia?.match(/\bforma (longa|breve)\b/i)?.[1]
  if (label) return label.toLowerCase() === 'breve' ? 'Forma breve' : 'Forma longa'
  return option.referencia || option.titulo || `Opção ${index + 1}`
}

function Readings({ celebration, size }: { celebration: Celebration; size: number }) {
  const [selected, setSelected] = useState(0)
  const [forms, setForms] = useState<Record<number, number>>({})
  const readings = celebration.leituras ?? []
  const reading = readings[selected]
  const option = reading?.opcoes?.[forms[selected] ?? 0]

  if (!reading) return <p role="status">As leituras desta celebração estão indisponíveis.</p>
  return <>
    <Tabs value={selected} onChange={(_, value: number) => setSelected(value)}
      variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile aria-label="Seções da liturgia">
      {readings.map(({ rotulo, ordem }, index) => <Tab key={ordem} id={`liturgia-aba-${index}`} label={rotulo}
        aria-controls="liturgia-leitura" />)}
    </Tabs>
    <section id="liturgia-leitura" role="tabpanel" aria-labelledby={`liturgia-aba-${selected}`} tabIndex={0} className="liturgy-reading">
      <h3>{reading.rotulo}</h3>
      {reading.opcoes.length > 1 && <label className="liturgy-form-option">Forma da leitura
        <PortalSelect value={forms[selected] ?? 0} onChange={(event) => setForms((previous) => ({
          ...previous, [selected]: Number(event.target.value),
        }))}>
          {reading.opcoes.map((form, index) => <option key={index} value={index}>{optionLabel(form, index)}</option>)}
        </PortalSelect>
      </label>}
      {option ? <>
        {option.referencia && <p className="liturgy-reference">{option.referencia}</p>}
        {option.titulo && <p className="liturgy-reading-title">{option.titulo}</p>}
        <div className="liturgy-prose" style={{ fontSize: `${size / 16}rem` }}>
          {option.refrao && <p className="liturgy-refrain"><strong>{option.refrao}</strong></p>}
          <p className="liturgy-text">{option.texto}</p>
        </div>
      </> : <p>O texto desta seção está indisponível.</p>}
    </section>
  </>
}

export function LiturgyPage({ requestedDate, navigate }: { requestedDate: string | null; navigate: Navigate }) {
  const today = todayInBrasilia()
  const date = validLiturgyDate(requestedDate) ? requestedDate : today
  const previousDate = adjacentLiturgyDate(date, -1)
  const nextDate = adjacentLiturgyDate(date, 1)
  const invalidDate = requestedDate !== null && !validLiturgyDate(requestedDate)
  const [result, setResult] = useState<{ date: string; day: LiturgyDay } | null>(null)
  const [failure, setFailure] = useState<{ date: string; message: string } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [selectedCelebration, setSelectedCelebration] = useState<{ date: string; id: string } | null>(null)
  const [size, setSize] = useState(preferredSize)

  useEffect(() => {
    if (invalidDate) return
    const work = new AbortController()
    loadLiturgy(date, work.signal).then((day) => {
      if (!work.signal.aborted) setResult({ date, day })
    }).catch((error: unknown) => {
      if (!work.signal.aborted) setFailure({ date, message: error instanceof Error && error.message === 'A data informada é inválida.'
        ? error.message : 'A liturgia desta data está indisponível.' })
    })
    return () => work.abort()
  }, [attempt, date, invalidDate])

  function chooseDate(value: string) {
    if (!validLiturgyDate(value)) return
    setResult(null)
    setFailure(null)
    setSelectedCelebration(null)
    if (value === date && !invalidDate) setAttempt((current) => current + 1)
    navigate(liturgyUrl(value))
  }

  function changeSize(delta: number) {
    const next = Math.max(minSize, Math.min(maxSize, size + delta))
    setSize(next)
    try { window.localStorage.setItem(sizeKey, String(next)) } catch { /* Keep the preference for this visit. */ }
  }

  const day = !invalidDate && result?.date === date ? result.day : null
  const celebration = day && ((selectedCelebration?.date === date
    ? day.celebracoes.find(({ id }) => id === selectedCelebration.id) : undefined)
    ?? day.celebracoes.find(({ principal }) => principal) ?? day.celebracoes[0])
  const error = invalidDate ? 'A data do link é inválida. Escolha uma data para consultar.' : failure?.date === date ? failure.message : ''

  return <div className="liturgy">
    <div className="liturgy-heading">
      <MenuBookRounded aria-hidden="true" />
      <h1 id="page-title">Liturgia Diária</h1>
    </div>
    <div className="liturgy-toolbar">
      <div className="liturgy-date">
        <label htmlFor="liturgy-date">Data</label>
        <div className="liturgy-date-stepper">
          <Button className="liturgy-arrow" variant="outlined" aria-label="Dia anterior" disabled={!previousDate}
            onClick={() => { if (previousDate) chooseDate(previousDate) }}><ChevronLeftRounded /></Button>
          <PortalInput id="liturgy-date" type="date" value={invalidDate ? '' : date} onChange={(event) => chooseDate(event.target.value)} />
          <Button className="liturgy-arrow" variant="outlined" aria-label="Próximo dia" disabled={!nextDate}
            onClick={() => { if (nextDate) chooseDate(nextDate) }}><ChevronRightRounded /></Button>
        </div>
      </div>
      <Button className="liturgy-today" variant="outlined" onClick={() => chooseDate(todayInBrasilia())}>Hoje</Button>
    </div>
    {error ? <div className="liturgy-feedback">
      <Alert severity="error">{error}</Alert>
      {!invalidDate && <Button variant="outlined" onClick={() => { setFailure(null); setResult(null); setAttempt((current) => current + 1) }}>Tentar novamente</Button>}
    </div> : !celebration ? <div className="liturgy-feedback" role="status">
      <span>Carregando a liturgia…</span>
      <LinearProgress aria-hidden="true" />
    </div> : <>
      <section className="liturgy-celebration" aria-labelledby="liturgy-celebration-title">
        <time dateTime={date}>{liturgyDateLabel(date)}</time>
        <h2 id="liturgy-celebration-title">{celebration.liturgia}</h2>
        {celebration.cor && <p className="liturgy-color">Cor litúrgica · <strong>{celebration.cor}</strong></p>}
      </section>
      <div className="liturgy-controls">
        {day && day.celebracoes.length > 1 && <label className="liturgy-celebration-choice">Celebração
          <PortalSelect value={celebration.id} onChange={(event) => setSelectedCelebration({ date, id: event.target.value })}>
            {day.celebracoes.map(({ id, liturgia }) => <option key={id} value={id}>{liturgia}</option>)}
          </PortalSelect>
        </label>}
        <div className="liturgy-text-size" role="group" aria-label="Tamanho do texto">
          <Button variant="outlined" aria-label="Diminuir texto" disabled={size <= minSize} onClick={() => changeSize(-1)}>A−</Button>
          <Button variant="outlined" aria-label="Aumentar texto" disabled={size >= maxSize} onClick={() => changeSize(1)}>A+</Button>
        </div>
      </div>
      <Readings key={date + celebration.id} celebration={celebration} size={size} />
    </>}
  </div>
}
