import { createPageFreshness } from './pageCache'

describe('createPageFreshness', () => {
  const TTL = 1000

  it('pide red la primera vez y sirve caché dentro del TTL', () => {
    const freshness = createPageFreshness(TTL)
    const key = freshness.keyOf('store-1', { page: 2, max: 20 })
    expect(freshness.policyFor(key, 0)).toBe('cache-and-network')
    expect(freshness.policyFor(key, 999)).toBe('cache-first')
    expect(freshness.policyFor(key, 1000)).toBe('cache-and-network')
  })

  it('la clave ignora el orden de claves y los undefined, y separa tiendas', () => {
    const freshness = createPageFreshness(TTL)
    expect(freshness.keyOf('s', { page: 1, search: undefined, max: 20 }))
      .toBe(freshness.keyOf('s', { max: 20, page: 1 }))
    expect(freshness.keyOf('a', { page: 1 })).not.toBe(freshness.keyOf('b', { page: 1 }))
    expect(freshness.keyOf('s', { page: 1 })).not.toBe(freshness.keyOf('s', { page: 2 }))
  })

  it('invalidateAll y forget obligan a revalidar', () => {
    const freshness = createPageFreshness(TTL)
    const a = freshness.keyOf('s', { page: 1 })
    const b = freshness.keyOf('s', { page: 2 })
    freshness.markFresh(a, 0)
    freshness.markFresh(b, 0)
    freshness.forget(a)
    expect(freshness.isFresh(a, 1)).toBe(false)
    expect(freshness.isFresh(b, 1)).toBe(true)
    freshness.invalidateAll()
    expect(freshness.isFresh(b, 1)).toBe(false)
  })

  it('acota el número de páginas registradas', () => {
    const freshness = createPageFreshness(TTL)
    const first = freshness.keyOf('s', { page: 1 })
    for (let page = 1; page <= 201; page++) {freshness.markFresh(freshness.keyOf('s', { page }), 0)}
    expect(freshness.isFresh(first, 1)).toBe(false)
    expect(freshness.isFresh(freshness.keyOf('s', { page: 201 }), 1)).toBe(true)
  })
})
