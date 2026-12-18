import type { WorkflowDraft } from './draft'
import {
  allowedFrom, blockedReason, flowChanges, flowIssues, modeOf, orderedDraft, splitByDirection
} from './flow-rules'

const draft = (transitions: Array<[string, string]>, locked: string[] = [], enabled = true): WorkflowDraft => ({
  enabled, transitions: new Set(transitions.map(([a, b]) => `${a}>${b}`)), locked: new Set(locked), version: 1
})
const ids = ['recibido', 'cocina', 'empacado', 'camino', 'entregado']

describe('reglas del recorrido (mismas que el backend)', () => {
  it('libre: cualquier etapa a cualquier otra; sin etapa: se coloca en cualquiera', () => {
    const free = draft([], [], false)
    expect(allowedFrom(free, 'cocina', ids)).toEqual(['recibido', 'empacado', 'camino', 'entregado'])
    expect(allowedFrom(draft([['cocina', 'empacado']]), null, ids)).toEqual(ids)
  })

  it('una etapa final no tiene salida aunque queden transiciones guardadas', () => {
    const d = draft([['entregado', 'cocina']], ['entregado'])
    expect(allowedFrom(d, 'entregado', ids)).toEqual([])
    expect(blockedReason(d, 'entregado', id => id.toUpperCase())).toMatch(/termina el recorrido/)
  })

  it('paso a paso: cada etapa a la siguiente; con retroceso, también a la anterior y sin final fijo', () => {
    const linear = orderedDraft(draft([]), ids, false)
    expect(allowedFrom(linear, 'cocina', ids)).toEqual(['empacado'])
    expect([...linear.locked]).toEqual(['entregado'])
    const back = orderedDraft(draft([]), ids, true)
    expect(allowedFrom(back, 'cocina', ids)).toEqual(['recibido', 'empacado'])
    expect(back.locked.size).toBe(0)
  })

  it('reconoce el modo de lo guardado', () => {
    expect(modeOf(draft([], [], false), ids)).toEqual({ mode: 'free', allowBack: false })
    expect(modeOf(orderedDraft(draft([]), ids, false), ids)).toEqual({ mode: 'ordered', allowBack: false })
    expect(modeOf(orderedDraft(draft([]), ids, true), ids)).toEqual({ mode: 'ordered', allowBack: true })
    // Bifurcación: cocina puede ir a empacado o directo a camino.
    const branched = orderedDraft(draft([]), ids, false)
    branched.transitions.add('cocina>camino')
    expect(modeOf(branched, ids).mode).toBe('custom')
  })

  it('separa avanzar y volver según el orden de las etapas', () => {
    expect(splitByDirection('empacado', ['recibido', 'camino', 'entregado'], ids)).toEqual({ forward: ['camino', 'entregado'], back: ['recibido'] })
  })
})

describe('avisos del recorrido', () => {
  it('flujo completo: sin avisos', () => {
    expect(flowIssues(orderedDraft(draft([]), ids, false), ids)).toEqual([])
  })

  it('detecta la etapa sin salida, la falta de final y la etapa a la que nadie llega', () => {
    const d = draft([['recibido', 'cocina'], ['cocina', 'recibido']])
    const kinds = flowIssues(d, ids).map(i => `${i.kind}:${i.stageId ?? '-'}:${i.severity}`)
    expect(kinds).toEqual(expect.arrayContaining([
      'stuck:empacado:problem', 'stuck:camino:problem', 'stuck:entregado:problem', 'noEnd:-:tip', 'unreached:empacado:tip'
    ]))
    // Un ciclo sin salida hacia el final no bloquea: recibido ⇄ cocina tienen salida.
    expect(kinds.some(k => k.startsWith('stuck:recibido') || k.startsWith('stuck:cocina'))).toBe(false)
  })

  it('sin ningún movimiento: un único aviso con la causa, no uno por etapa', () => {
    expect(flowIssues(draft([], ['entregado']), ids)).toEqual([{ kind: 'empty', stageId: null, severity: 'problem' }])
  })

  it('con el flujo libre no hay avisos (todo se mueve)', () => {
    expect(flowIssues(draft([], [], false), ids)).toEqual([])
  })

  it('varios finales son válidos', () => {
    const d = draft([['recibido', 'cocina'], ['cocina', 'empacado'], ['cocina', 'camino'], ['empacado', 'entregado'], ['camino', 'entregado']], ['entregado', 'empacado'])
    expect(flowIssues(d, ids).filter(i => i.severity === 'problem')).toEqual([])
  })

  it('escala a 20+ etapas sin avisos en un flujo lineal', () => {
    const many = Array.from({ length: 24 }, (_, i) => `s${i}`)
    expect(flowIssues(orderedDraft(draft([]), many, false), many)).toEqual([])
    expect(allowedFrom(orderedDraft(draft([]), many, true), 's10', many)).toEqual(['s9', 's11'])
  })
})

describe('cambios respecto a lo guardado', () => {
  it('cuenta movimientos añadidos y quitados y finales nuevos', () => {
    const before = draft([['recibido', 'cocina']], ['entregado'])
    const after = draft([['cocina', 'empacado']], ['empacado'])
    expect(flowChanges(before, after)).toEqual({ modeChanged: false, added: 1, removed: 1, newEnds: ['empacado'], oldEnds: ['entregado'] })
  })

  it('pasar a libre es un cambio de modo', () => {
    expect(flowChanges(draft([['recibido', 'cocina']]), draft([['recibido', 'cocina']], [], false)).modeChanged).toBe(true)
  })
})
