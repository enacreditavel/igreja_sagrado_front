import { ActionButton } from './portalTheme'
import CloseRounded from '@mui/icons-material/CloseRounded'
import { useEffect, useRef, useState } from 'react'
import { ApiError, request } from './auth'
import { calendarUrl, formatDateTime } from './calendar/types'
import { calendarEntryLabel } from './calendar/labels'
import { requestsPath } from './participation'
import { PortalIcon, PortalLink } from './PortalNavigation'
import type { Navigate } from './PortalNavigation'

type PortalNotification = {
  id: string
  type: string
  targetType: 'MEMBERSHIP_REQUEST' | 'CALENDAR_EVENT'
  targetId: string
  accessible: boolean
  title: string | null
  createdAt: string
  responseDeadline: string | null
  actorName: string | null
  readAt: string | null
}

export function NotificationCenter({ token, navigate, onSessionEnd, initialOpen, route }: {
  token: string
  navigate: Navigate
  onSessionEnd: (message: string) => void
  initialOpen: boolean
  route: string
}) {
  const [items, setItems] = useState<PortalNotification[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [open, setOpen] = useState(initialOpen)
  const anchor = useRef<HTMLDivElement>(null)
  const bell = useRef<HTMLButtonElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  useEffect(() => { setOpen(initialOpen) }, [initialOpen, route])

  useEffect(() => {
    if (!open) return
    close.current?.focus()
    function dismiss(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        setOpen(false); bell.current?.focus()
      }
    }
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !anchor.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('keydown', dismiss)
    document.addEventListener('pointerdown', outside)
    return () => {
      document.removeEventListener('keydown', dismiss)
      document.removeEventListener('pointerdown', outside)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    request('/api/v1/notifications', {
      signal: controller.signal,
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
    }).then((response) => response.json()).then((result: PortalNotification[]) => {
      if (!controller.signal.aborted) setItems(result)
    }).catch((failure) => {
      if (controller.signal.aborted) return
      if (failure instanceof ApiError && failure.status === 401) onSessionEnd('Entre novamente para consultar as notificações.')
      else setFailed(true)
    })
    return () => controller.abort()
  }, [attempt, onSessionEnd, open, token])

  function follow(item: PortalNotification, target: string) {
    if (!item.readAt) {
      const readAt = new Date().toISOString()
      setItems((previous) => previous?.map((notice) => notice.id === item.id ? { ...notice, readAt } : notice) ?? null)
      void request(`/api/v1/notifications/${encodeURIComponent(item.id)}/read`, {
        method: 'PUT', keepalive: true, headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {
        setItems((previous) => previous?.map((notice) => notice.id === item.id ? { ...notice, readAt: null } : notice) ?? null)
      })
    }
    setOpen(false)
    navigate(target)
  }

  return <div className="portal-notifications" ref={anchor}>
    <ActionButton ref={bell} type="button" className="portal-bell" aria-label="Central de notificações"
      aria-expanded={open} aria-controls="portal-notification-panel" onClick={() => setOpen(!open)}>
      <PortalIcon name="bell" />
    </ActionButton>
    {open && <section id="portal-notification-panel" className="portal-popover" aria-labelledby="portal-notification-title">
    <header className="portal-popover-heading">
      <h2 id="portal-notification-title">Notificações</h2>
      <ActionButton ref={close} type="button" className="portal-icon-button" aria-label="Fechar notificações"
        onClick={() => { setOpen(false); bell.current?.focus() }}><CloseRounded fontSize="small" /></ActionButton>
    </header>
    {failed ? <>
      <p className="feedback" role="alert">Não foi possível carregar as notificações.</p>
      <ActionButton className="secondary" type="button" onClick={() => { setFailed(false); setAttempt((value) => value + 1) }}>Tentar novamente</ActionButton>
    </> : items === null ? <p className="description" role="status">Carregando notificações…</p>
      : items.length === 0 ? <p className="description">Nenhuma notificação disponível.</p>
      : <ul className="portal-inbox">
        {items.map((item) => {
          const membership = item.targetType === 'MEMBERSHIP_REQUEST'
          const label = membership ? 'Solicitação de vínculo' : calendarEntryLabel(item.type)
          const target = membership ? `${requestsPath}?pedido=${encodeURIComponent(item.targetId)}` : calendarUrl('todos', item.targetId)
          return <li key={item.id} className={item.readAt ? 'notice-read' : 'notice-unread'}>
            <strong>{!item.readAt && <span className="notice-new"><span aria-hidden="true">●</span><span className="sr-only">Novo aviso </span></span>}
              {item.accessible && item.title ? item.title : label}</strong>
            {item.accessible && item.title && <span>{label}</span>}
            {item.accessible && item.actorName && <span>{item.actorName}</span>}
            <time dateTime={item.createdAt}>{formatDateTime(item.createdAt)}</time>
            {item.accessible && item.responseDeadline && <span>Prazo da equipe <time dateTime={item.responseDeadline}>{formatDateTime(item.responseDeadline)}</time></span>}
            {!item.accessible && <span>{membership ? 'Solicitação indisponível.' : 'Evento indisponível ou sem acesso.'}</span>}
            <PortalLink className="portal-row" to={target} navigate={(path) => follow(item, path)}>
              {membership ? 'Abrir solicitação' : 'Abrir no calendário'}<span aria-hidden="true">›</span>
            </PortalLink>
          </li>
        })}
      </ul>}
    </section>}
  </div>
}
