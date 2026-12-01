import {
 flowProblems, hasTransition, linearDraft, sameDraft, toDraft, toggleLocked, toggleTransition, toInput 
} from './draft'

const status = (idStatus: string, locked = false) => ({
  idStatus, name: idStatus.toUpperCase(), description: null, color: null, backgroundColor: null,
  state: 2, priority: 0, category: 'INTERNAL' as const, custom: false, locked
})
const workflow = {
  enabled: true, version: 4,
  statuses: [status('a'), status('b'), status('c', true)],
  transitions: [{ fromStatusId: 'a', toStatusId: 'b' }]
}

describe('borrador del flujo', () => {
  it('parte del flujo del servidor', () => {
    const draft = toDraft(workflow)
    expect(hasTransition(draft, 'a', 'b')).toBe(true)
    expect(draft.locked.has('c')).toBe(true)
    expect(sameDraft(draft, toDraft(workflow))).toBe(true)
  })

  it('no permite salir de un estado final ni ir a sí mismo', () => {
    const draft = toDraft(workflow)
    expect(toggleTransition(draft, 'c', 'a')).toBe(draft)
    expect(toggleTransition(draft, 'a', 'a')).toBe(draft)
  })

  it('bloquear un estado elimina sus salidas', () => {
    const locked = toggleLocked(toDraft(workflow), 'a')
    expect(hasTransition(locked, 'a', 'b')).toBe(false)
    expect(sameDraft(locked, toDraft(workflow))).toBe(false)
  })

  it('el input usa la versión editada y descarta estados que ya no existen', () => {
    const draft = toggleTransition(toDraft(workflow), 'b', 'x')
    expect(toInput(draft, ['a', 'b', 'c'])).toEqual({
      enabled: true, transitions: [{ fromStatusId: 'a', toStatusId: 'b' }], lockedStatusIds: ['c'], expectedVersion: 4
    })
  })

  it('«usar el orden del tablero» arma un camino a→b→c y termina en c', () => {
    const draft = linearDraft({ ...toDraft(workflow), enabled: false, transitions: new Set(['c>a']) }, ['a', 'b', 'c'])
    expect(draft.enabled).toBe(true)
    expect([...draft.transitions]).toEqual(['a>b', 'b>c'])
    expect([...draft.locked]).toEqual(['c'])
    expect(flowProblems(draft, ['a', 'b', 'c'])).toEqual({ stuck: new Set() })
  })

  it('detecta estados atascados (sin salida y sin «Aquí termina»)', () => {
    const { stuck } = flowProblems(toDraft(workflow), ['a', 'b', 'c'])
    expect([...stuck]).toEqual(['b'])
    expect(flowProblems({ ...toDraft(workflow), enabled: false }, ['a', 'b', 'c']).stuck.size).toBe(0)
  })
})
