import {
 useCallback, useEffect, useRef 
} from 'react'

/** Encabezado del panel nuevo: primero la tarea abierta, luego la guía y por último la primera sección. */
const PANELS = ['[data-panel]', '[data-stage]', 'section']

export const focusPanel = (root: ParentNode): boolean => {
  const panel = PANELS.map(selector => root.querySelector<HTMLElement>(selector)).find(Boolean)
  if (!panel) {return false}
  const heading = panel.querySelector<HTMLElement>('h2, h3') ?? panel
  heading.tabIndex = -1
  // La página ya decide a dónde desplazarse (aviso de resultado): el foco no compite con ella.
  heading.focus({ preventScroll: true })
  return true
}

const isTyping = () => {
  const element = document.activeElement
  return (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) && !element.disabled
}

/**
 * Lleva el foco al panel nuevo cuando el cambio lo pidió la persona (`request`). La carga inicial, los refrescos y los
 * avisos en tiempo real cambian la vista sin pedirlo: no mueven el foco.
 */
export const usePanelFocus = <T extends HTMLElement>(view: string) => {
  const root = useRef<T>(null)
  const latest = useRef(view)
  const requestedFrom = useRef<string | null>(null)
  const oneShot = useRef(false)
  // Sin dependencias: el panel puede tardar en aparecer (consulta en curso) y la petición sigue en pie.
  useEffect(() => {
    latest.current = view
    if (requestedFrom.current === view && oneShot.current) {requestedFrom.current = null}
    if (requestedFrom.current === null || requestedFrom.current === view || !root.current) {return}
    if (isTyping() || focusPanel(root.current)) {requestedFrom.current = null}
  })
  /** `now`: el cambio ya va en este mismo render. Si la vista no cambia, la petición caduca en vez de esperar un cambio ajeno. */
  const request = useCallback((now = false) => { requestedFrom.current = latest.current; oneShot.current = now }, [])
  const cancel = useCallback(() => { requestedFrom.current = null }, [])
  return { root, request, cancel }
}
