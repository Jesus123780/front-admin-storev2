import {
  buildDetailsUpdate,
  changedDetails,
  createLatestRequest,
  createSubmitLock,
  detailsAction,
  isDetailsDirty,
  isResumingProduct,
  resolvePrimaryAction,
  resolveProductId,
  resolveResumeOutcome,
  resolveStepMove,
  resolveStepStatuses,
  snapshotDetails,
  snapshotReplay,
  type StepFlowState
} from './stepFlow'

const state = (overrides: Partial<StepFlowState> = {}): StepFlowState => ({
  active: 0,
  furthest: 0,
  valid: [true, true, true, true],
  productId: null,
  detailsDirty: true,
  busy: false,
  ...overrides
})

describe('resolveStepMove: navegación', () => {
  it('retroceder siempre se permite y no guarda', () => {
    const result = resolveStepMove(state({ active: 3, furthest: 3, productId: 'p1', detailsDirty: false }), 0)
    expect(result).toEqual({ allowed: true, reason: null, blockedBy: null, requiresSave: false })
  })

  it('avanzar desde Detalles sin producto exige crearlo (no se puede saltar)', () => {
    expect(resolveStepMove(state(), 1)).toMatchObject({ allowed: true, requiresSave: true })
    expect(resolveStepMove(state(), 3)).toMatchObject({ allowed: true, requiresSave: true })
  })

  it('con Detalles inválido no avanza por el botón ni por el encabezado', () => {
    const invalid = state({ valid: [false, true, true, true] })
    expect(resolveStepMove(invalid, 1)).toMatchObject({ allowed: false, blockedBy: 0 })
    expect(resolveStepMove(invalid, 3)).toMatchObject({ allowed: false, blockedBy: 0 })
  })

  it('un paso intermedio inválido bloquea los posteriores', () => {
    const blocked = state({ active: 1, furthest: 1, productId: 'p1', detailsDirty: false, valid: [true, false, true, true] })
    expect(resolveStepMove(blocked, 2)).toMatchObject({ allowed: false, blockedBy: 1 })
    expect(resolveStepMove(blocked, 0).allowed).toBe(true)
  })

  it('con producto creado: guarda solo si Detalles cambió', () => {
    expect(resolveStepMove(state({ productId: 'p1', detailsDirty: true }), 1).requiresSave).toBe(true)
    expect(resolveStepMove(state({ productId: 'p1', detailsDirty: false }), 1).requiresSave).toBe(false)
    expect(resolveStepMove(state({ active: 1, productId: 'p1', detailsDirty: false }), 2).requiresSave).toBe(false)
  })

  it('no se mueve con un guardado en curso ni a pasos inexistentes', () => {
    expect(resolveStepMove(state({ busy: true, active: 2, productId: 'p1' }), 0).allowed).toBe(false)
    expect(resolveStepMove(state(), 9).allowed).toBe(false)
    expect(resolveStepMove(state(), -1).allowed).toBe(false)
  })

  it('sin producto y fuera de Detalles no se avanza', () => {
    expect(resolveStepMove(state({ active: 1, productId: null }), 2)).toMatchObject({ allowed: false, blockedBy: 0 })
  })
})

describe('resolveStepStatuses', () => {
  it('producto nuevo: actual y el resto pendientes (se llega creando)', () => {
    expect(resolveStepStatuses(state())).toEqual(['current', 'pending', 'pending', 'pending'])
  })

  it('Detalles inválido bloquea los demás; el error solo se pinta al revelarlo', () => {
    const invalid = state({ valid: [false, true, true, true] })
    expect(resolveStepStatuses(invalid)).toEqual(['current', 'blocked', 'blocked', 'blocked'])
    expect(resolveStepStatuses({ ...invalid, revealed: [true] })).toEqual(['error', 'blocked', 'blocked', 'blocked'])
  })

  it('pasos visitados quedan completados; uno inválido se marca con error', () => {
    const mid = state({ active: 2, furthest: 2, productId: 'p1', detailsDirty: false })
    expect(resolveStepStatuses(mid)).toEqual(['completed', 'completed', 'current', 'pending'])
    expect(resolveStepStatuses({ ...mid, valid: [true, false, true, true] })).toEqual(['completed', 'error', 'current', 'pending'])
  })

  it('al volver a un paso anterior, los ya visitados siguen completados', () => {
    const back = state({ active: 0, furthest: 2, productId: 'p1', detailsDirty: false })
    expect(resolveStepStatuses(back)).toEqual(['current', 'completed', 'completed', 'pending'])
  })
})

describe('acciones del botón principal', () => {
  it('Detalles: crear, guardar o continuar según producto y cambios', () => {
    expect(detailsAction(null, false)).toBe('create')
    expect(detailsAction('p1', true)).toBe('update')
    expect(detailsAction('p1', false)).toBe('none')
    expect(resolvePrimaryAction({ active: 0, productId: null, detailsDirty: true, stepCount: 4 }).label).toBe('Crear y continuar')
    expect(resolvePrimaryAction({ active: 0, productId: 'p1', detailsDirty: true, stepCount: 4 }).label).toBe('Guardar y continuar')
    expect(resolvePrimaryAction({ active: 0, productId: 'p1', detailsDirty: false, stepCount: 4 }).label).toBe('Continuar')
  })

  it('pasos intermedios continúan y el último finaliza', () => {
    expect(resolvePrimaryAction({ active: 1, productId: 'p1', detailsDirty: false, stepCount: 4 }).label).toBe('Continuar')
    expect(resolvePrimaryAction({ active: 3, productId: 'p1', detailsDirty: false, stepCount: 4 }).label).toBe('Finalizar')
  })
})

describe('cambios pendientes de Detalles', () => {
  const form = {
    names: '  Combo   doble ',
    values: { ProPrice: '1000', ProDescuento: '', ValueDelivery: '500', ProDescription: 'rico', carProId: 'c1', ProBarCode: ' 770 ', taxCode: '', priceIncludesTax: null },
    freeShipping: false
  }

  it('normaliza: espacios, vacíos y montos equivalentes no cuentan como cambio', () => {
    const saved = snapshotDetails(form)
    expect(saved.pName).toBe('Combo doble')
    expect(saved.ProBarCode).toBe('770')
    const same = snapshotDetails({ ...form, names: 'Combo doble', values: { ...form.values, ProPrice: 1000, ProDescuento: 0, ProBarCode: '770' } })
    expect(isDetailsDirty(saved, same)).toBe(false)
  })

  it('detecta exactamente los campos que cambiaron', () => {
    const saved = snapshotDetails(form)
    const edited = snapshotDetails({ ...form, values: { ...form.values, ProPrice: '1200', ProDescription: 'muy rico' } })
    expect(changedDetails(saved, edited).sort()).toEqual(['ProDescription', 'ProPrice'])
    expect(isDetailsDirty(saved, edited)).toBe(true)
    expect(isDetailsDirty(null, edited)).toBe(true)
  })

  it('arma la actualización solo con lo que cambió y nunca crea de nuevo', () => {
    const saved = snapshotDetails(form)
    const edited = snapshotDetails({ ...form, values: { ...form.values, ProPrice: '1200' } })
    expect(buildDetailsUpdate('p1', saved, edited)).toEqual({ pId: 'p1', ProPrice: 1200 })
    expect(buildDetailsUpdate('p1', saved, saved)).toBeNull()
  })

  it('alta repetida: sin correcciones no edita; volver a «heredar» el impuesto sí se envía', () => {
    const current = snapshotDetails({ ...form, values: { ...form.values, supplyType: 'PURCHASED' } })
    const created = { pName: 'Combo doble', ProPrice: 1000, ProDescuento: 0, ValueDelivery: null, ProDescription: 'rico', carProId: 'c1', ProBarCode: '770', taxCode: null, priceIncludesTax: null, supplyType: 'PURCHASED', ProDelivery: 0 }
    expect(buildDetailsUpdate('p1', snapshotReplay(created, current), current, { taxCode: null })).toBeNull()
    expect(buildDetailsUpdate('p1', snapshotReplay({ ...created, taxCode: 'IVA_19' }, current), current, { taxCode: null, priceIncludesTax: null }))
      .toEqual({ pId: 'p1', taxCode: null, priceIncludesTax: null })
    expect(buildDetailsUpdate('p1', snapshotReplay({ ...created, ValueDelivery: 300 }, current), current)).toMatchObject({ ValueDelivery: 500 })
  })

  it('envío gratis pone el domicilio en 0 y marca el producto', () => {
    const saved = snapshotDetails(form)
    const free = snapshotDetails({ ...form, freeShipping: true })
    expect(buildDetailsUpdate('p1', saved, free)).toEqual({ pId: 'p1', ValueDelivery: 0, ProDelivery: 1, ProOutstanding: 1 })
  })

  it('vaciar categoría o código de barras no los borra en el backend', () => {
    const saved = snapshotDetails(form)
    const cleared = snapshotDetails({ ...form, values: { ...form.values, carProId: '', ProBarCode: '' } })
    expect(buildDetailsUpdate('p1', saved, cleared)).toBeNull()
  })

  it('el tipo de producto viaja al elegirlo y no se borra', () => {
    const saved = snapshotDetails(form)
    const typed = snapshotDetails({ ...form, values: { ...form.values, supplyType: 'PREPARED' } })
    expect(buildDetailsUpdate('p1', saved, typed)).toEqual({ pId: 'p1', supplyType: 'PREPARED' })
    expect(buildDetailsUpdate('p1', typed, saved)).toBeNull()
  })

  it('la unidad de medida viaja si cambia y quitarla envía null', () => {
    const saved = snapshotDetails(form)
    const pound = snapshotDetails({ ...form, values: { ...form.values, measureUnit: 'POUND' } })
    expect(buildDetailsUpdate('p1', saved, pound)).toEqual({ pId: 'p1', measureUnit: 'POUND' })
    expect(buildDetailsUpdate('p1', pound, saved)).toEqual({ pId: 'p1', measureUnit: null })
    expect(buildDetailsUpdate('p1', pound, pound)).toBeNull()
  })

  it('el impuesto solo viaja si cambió', () => {
    const saved = snapshotDetails(form)
    const taxed = snapshotDetails({ ...form, values: { ...form.values, taxCode: 'IVA_19' } })
    const taxInput = { taxCode: 'IVA_19', priceIncludesTax: null }
    expect(buildDetailsUpdate('p1', saved, taxed, taxInput)).toEqual({ pId: 'p1', ...taxInput })
    const priced = snapshotDetails({ ...form, values: { ...form.values, ProPrice: 1 } })
    expect(buildDetailsUpdate('p1', saved, priced, taxInput)).toEqual({ pId: 'p1', ProPrice: 1 })
  })
})

describe('concurrencia', () => {
  it('el candado ignora el doble clic: la segunda ejecución no corre', async () => {
    const lock = createSubmitLock()
    const task = jest.fn(async () => { await new Promise(resolve => setTimeout(resolve, 10)); return 'ok' })
    const [first, second] = await Promise.all([lock.run(task), lock.run(task)])
    expect(first).toBe('ok')
    expect(second).toBeUndefined()
    expect(task).toHaveBeenCalledTimes(1)
    expect(lock.isLocked()).toBe(false)
  })

  it('el candado se libera aunque la tarea falle (permite reintentar)', async () => {
    const lock = createSubmitLock()
    await expect(lock.run(async () => { throw new Error('sin conexión') })).rejects.toThrow('sin conexión')
    await expect(lock.run(async () => 'reintento')).resolves.toBe('reintento')
  })

  it('solo la última petición es vigente; las anteriores se descartan', () => {
    const requests = createLatestRequest()
    const first = requests.next()
    const second = requests.next()
    expect(requests.isLatest(first)).toBe(false)
    expect(requests.isLatest(second)).toBe(true)
    requests.invalidate()
    expect(requests.isLatest(second)).toBe(false)
  })
})

describe('resolveProductId: producto en curso', () => {
  it('usa el identificador del formulario antes que la URL', () => {
    expect(resolveProductId({ pId: 'p1', food: 'p0' })).toBe('p1')
    expect(resolveProductId({ pId: 'p1', food: 'p0', embedded: true })).toBe('p1')
  })

  it('retoma el producto de la URL salvo que ya se haya descartado', () => {
    expect(resolveProductId({ pId: '', food: 'p0' })).toBe('p0')
    expect(resolveProductId({ pId: null, food: 'p0', dismissedFood: 'p0' })).toBe('')
    expect(resolveProductId({ food: 'p1', dismissedFood: 'p0' })).toBe('p1')
    expect(resolveProductId({ food: null })).toBe('')
  })

  it('embebido en la venta ignora `food`: un segundo escaneo no edita el producto anterior', () => {
    expect(resolveProductId({ pId: '', food: 'anterior', embedded: true })).toBe('')
    expect(resolveProductId({ food: 'anterior', dismissedFood: null, embedded: true })).toBe('')
  })
})

describe('retomar un producto existente', () => {
  it('está ocupado mientras no llegan los datos del producto', () => {
    expect(isResumingProduct({ productId: 'p1', savedDetails: null })).toBe(true)
    expect(isResumingProduct({ productId: 'p1', savedDetails: snapshotDetails({ names: 'Combo' }) })).toBe(false)
    expect(isResumingProduct({ productId: null, savedDetails: null })).toBe(false)
  })

  it('crear no cuenta como retomar (el guardado propio ya bloquea el flujo)', () => {
    expect(isResumingProduct({ productId: 'p1', savedDetails: null, saving: true })).toBe(false)
  })

  it('mientras se retoma no se navega ni se guarda', () => {
    const resuming = state({ productId: 'p1', detailsDirty: false, busy: isResumingProduct({ productId: 'p1', savedDetails: null }) })
    expect(resolveStepMove(resuming, 1)).toMatchObject({ allowed: false, requiresSave: false })
  })

  it('distingue fallo de red, producto inexistente y producto cargado', () => {
    expect(resolveResumeOutcome(undefined, 'p1')).toBe('failed')
    expect(resolveResumeOutcome({ error: new Error('Network error') }, 'p1')).toBe('failed')
    expect(resolveResumeOutcome({ data: { productFoodsOne: { pId: 'p1' } }, error: new Error('parcial') }, 'p1')).toBe('failed')
    expect(resolveResumeOutcome({ data: null }, 'p1')).toBe('failed')
    expect(resolveResumeOutcome({ data: { productFoodsOne: null } }, 'p1')).toBe('missing')
    expect(resolveResumeOutcome({ data: { productFoodsOne: { pId: 'otro' } } }, 'p1')).toBe('missing')
    expect(resolveResumeOutcome({ data: { productFoodsOne: { pId: 'p1' } } }, 'p1')).toBe('loaded')
  })
})
