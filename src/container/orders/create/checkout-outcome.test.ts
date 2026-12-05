import { describeRecovery, resolveRecoveryPhase } from './checkout-outcome'

const base = { pendingReference: null, storageIssue: null, canRetry: false, canDiscard: false, cartAvailable: true }

describe('resolveRecoveryPhase', () => {
  it('sin intento ni problema: none', () => {
    expect(resolveRecoveryPhase(base)).toEqual({ kind: 'none' })
    expect(resolveRecoveryPhase({ ...base, pendingReference: '  ', storageIssue: '' })).toEqual({ kind: 'none' })
  })

  it('intento con referencia: resultado desconocido (conserva el mensaje de caja)', () => {
    expect(resolveRecoveryPhase({ ...base, pendingReference: 'T-1', storageIssue: 'No se pudo leer la caja.', canRetry: true }))
      .toEqual({ kind: 'unknown', reference: 'T-1', message: 'No se pudo leer la caja.', canRetry: true, cartAvailable: true })
  })

  it('el servidor confirmó que no hubo cobro: no-charge (prevalece sobre desconocido)', () => {
    expect(resolveRecoveryPhase({ ...base, pendingReference: 'T-1', canDiscard: true, canRetry: true }))
      .toEqual({ kind: 'no-charge', reference: 'T-1', message: null, canRetry: true, cartAvailable: true })
  })

  it('no-charge conserva el mensaje de caja si coexiste', () => {
    expect(resolveRecoveryPhase({ ...base, pendingReference: 'T-1', canDiscard: true, storageIssue: 'No se pudo leer la caja.' }))
      .toEqual({ kind: 'no-charge', reference: 'T-1', message: 'No se pudo leer la caja.', canRetry: false, cartAvailable: true })
  })

  it('problema de almacenamiento sin referencia: storage-issue', () => {
    expect(resolveRecoveryPhase({ ...base, storageIssue: 'Almacenamiento no disponible.' }))
      .toEqual({ kind: 'storage-issue', message: 'Almacenamiento no disponible.', cartAvailable: true })
  })

  it('propaga la disponibilidad real del carrito a cada fase', () => {
    const noCart = { ...base, cartAvailable: false }
    expect(resolveRecoveryPhase({ ...noCart, storageIssue: 'X' })).toMatchObject({ kind: 'storage-issue', cartAvailable: false })
    expect(resolveRecoveryPhase({ ...noCart, pendingReference: 'T-1' })).toMatchObject({ kind: 'unknown', cartAvailable: false })
    expect(resolveRecoveryPhase({ ...noCart, pendingReference: 'T-1', canDiscard: true })).toMatchObject({ kind: 'no-charge', cartAvailable: false })
  })
})

describe('describeRecovery: responde dinero, venta y carrito', () => {
  const fact = (copy: ReturnType<typeof describeRecovery>, label: string): string | undefined =>
    copy?.facts.find(item => item.label === label)?.value
  const CART = '¿El carrito sigue disponible?'

  it('none: nada que mostrar', () => {
    expect(describeRecovery({ kind: 'none' })).toBeNull()
  })

  it('desconocido: nunca afirma que el dinero se registró ni que no', () => {
    const copy = describeRecovery({ kind: 'unknown', reference: 'T-1', message: null, canRetry: false, cartAvailable: true })
    expect(copy?.tone).toBe('unknown')
    expect(copy?.description).toMatch(/No vuelvas a cobrar/)
    expect(fact(copy, '¿Se registró el dinero?')).toBe('Sin confirmar')
    expect(fact(copy, '¿Existe la venta?')).toBe('Sin confirmar')
    expect(fact(copy, CART)).toBe('Sí')
  })

  it('sin cobro confirmado por el servidor: dinero y venta = No', () => {
    const copy = describeRecovery({ kind: 'no-charge', reference: 'T-1', message: null, canRetry: false, cartAvailable: true })
    expect(copy?.tone).toBe('info')
    expect(copy?.description).toBe('El servidor confirma que este intento no tiene ningún cobro. Descártalo para volver a cobrar.')
    expect(fact(copy, '¿Se registró el dinero?')).toBe('No')
    expect(fact(copy, '¿Existe la venta?')).toBe('No')
  })

  it('no-charge con problema de caja: muestra el motivo además de la indicación', () => {
    const copy = describeRecovery({ kind: 'no-charge', reference: 'T-1', message: 'No se pudo leer la caja.', canRetry: false, cartAvailable: true })
    expect(copy?.description).toBe('No se pudo leer la caja. El servidor confirma que este intento no tiene ningún cobro. Descártalo para volver a cobrar.')
  })

  it('problema de almacenamiento: incluye el motivo y pide no cobrar', () => {
    const copy = describeRecovery({ kind: 'storage-issue', message: 'Almacenamiento no disponible.', cartAvailable: true })
    expect(copy?.description).toBe('Almacenamiento no disponible. No vuelvas a cobrar hasta revisar la caja.')
    expect(fact(copy, '¿Se registró el dinero?')).toBe('Sin confirmar')
  })

  it('el carrito solo se afirma disponible si existe (tras recarga o fallo de caja puede no existir)', () => {
    expect(fact(describeRecovery({ kind: 'storage-issue', message: 'X', cartAvailable: false }), CART)).toBe('No')
    expect(fact(describeRecovery({ kind: 'unknown', reference: 'T-1', message: null, canRetry: false, cartAvailable: false }), CART)).toBe('No')
    expect(fact(describeRecovery({ kind: 'no-charge', reference: 'T-1', message: null, canRetry: false, cartAvailable: false }), CART)).toBe('No')
    expect(fact(describeRecovery({ kind: 'storage-issue', message: 'X', cartAvailable: true }), CART)).toBe('Sí')
  })
})
