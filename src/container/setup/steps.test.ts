import {
  actionLabel, buildSetupSteps, clearSetupRedirectFlags, decideSetupRedirect, isSetupFlowPath, setupRedirectFlag, type StoreSetupStatus, summarizeSetup
} from './steps'

const status = (overrides: Partial<StoreSetupStatus> = {}): StoreSetupStatus => ({
  requiredComplete: false,
  dismissed: false,
  completed: 0,
  total: 5,
  steps: [
    { key: 'storeProfile', done: false, required: false, count: 2 },
    { key: 'schedules', done: false, required: true, count: 0 },
    { key: 'categories', done: true, required: true, count: 1 },
    { key: 'products', done: false, required: true, count: 0 },
    { key: 'tables', done: false, required: false, count: 0 }
  ],
  ...overrides
})

describe('buildSetupSteps', () => {
  it('orders required steps first and appends the optional printer', () => {
    const steps = buildSetupSteps(status(), { available: true, defaultPrinter: null })
    expect(steps.map(step => step.key)).toEqual(['schedules', 'categories', 'products', 'storeProfile', 'tables', 'printer'])
    expect(steps.find(step => step.key === 'printer')).toMatchObject({ required: false, done: false })
  })

  it('marks the printer done when the workstation has one', () => {
    const printer = buildSetupSteps(status(), { available: true, defaultPrinter: 'EPSON' }).at(-1)
    expect(printer).toMatchObject({ done: true, detail: 'Usando EPSON' })
  })

  it('explains the printer step when the print server is not running', () => {
    expect(buildSetupSteps(status(), { available: false }).at(-1)?.detail).toMatch(/escritorio/)
    expect(buildSetupSteps(status(), null).at(-1)?.done).toBe(false)
  })

  it('taxes: shows the declared regime, what is missing and links to the settings card', () => {
    const taxes = { key: 'taxes' as const, done: false, required: true, count: 1, missing: ['buyerDocument' as const] }
    const [step] = buildSetupSteps(status({ steps: [taxes] }), null, 'Responsable de IVA.')
    expect(step).toMatchObject({ required: true, state: 'progress', href: '/configuration/general#fiscal-setup' })
    expect(step.detail).toBe('Régimen declarado: Responsable de IVA. Falta indicar qué documento recibe tu cliente.')
    expect(buildSetupSteps(status({ steps: [{ ...taxes, done: true, missing: [] }] }))[0]).toMatchObject({ done: true, detail: null })
  })

  it('describes counts', () => {
    const steps = buildSetupSteps(status())
    expect(steps.find(step => step.key === 'categories')?.detail).toBe('1 categoría')
    expect(steps.find(step => step.key === 'storeProfile')?.detail).toBe('2 de 3 datos completos')
  })
})

describe('decideSetupRedirect', () => {
  const base = { pathname: '/dashboard', accessReady: true, canConfigure: true, status: status(), alreadyEvaluated: false }

  it('redirects a store missing required steps', () => {
    expect(decideSetupRedirect(base)).toBe('redirect')
  })

  it.each([
    ['until access resolves', { accessReady: false, canConfigure: false }],
    ['until the status loads', { status: undefined }]
  ])('waits %s', (_label, overrides) => {
    expect(decideSetupRedirect({ ...base, ...overrides })).toBe('wait')
  })

  it.each([
    ['without permission', { canConfigure: false }],
    ['when required steps are done', { status: status({ requiredComplete: true }) }],
    ['when the merchant chose "Configurar después"', { status: status({ dismissed: true }) }],
    ['from a setup step screen (start page in the flow)', { pathname: '/products/products' }],
    ['once already evaluated this session', { alreadyEvaluated: true }]
  ])('settles without redirecting %s', (_label, overrides) => {
    expect(decideSetupRedirect({ ...base, ...overrides })).toBe('done')
  })

  it('does not redirect later routes after the first one settled', () => {
    expect(decideSetupRedirect({ ...base, pathname: '/products/products' })).toBe('done')
    expect(decideSetupRedirect({ ...base, pathname: '/orders', alreadyEvaluated: true })).toBe('done')
  })

  it('sends an owner without a license to the plans, even with the setup complete', () => {
    expect(decideSetupRedirect({ ...base, planChoice: 'yes' })).toBe('plans')
    expect(decideSetupRedirect({ ...base, planChoice: 'yes', status: status({ requiredComplete: true }) })).toBe('plans')
    expect(decideSetupRedirect({ ...base, planChoice: 'yes', pathname: '/plans' })).toBe('done')
    expect(decideSetupRedirect({ ...base, planChoice: 'yes', alreadyEvaluated: true })).toBe('done')
    expect(decideSetupRedirect({ ...base, planChoice: 'unknown' })).toBe('wait')
  })

  it('clears every store flag on logout and keeps other keys', () => {
    window.sessionStorage.setItem(setupRedirectFlag('store-a'), '1')
    window.sessionStorage.setItem(setupRedirectFlag('store-b'), '1')
    window.sessionStorage.setItem('pos:start-page', '1')
    clearSetupRedirectFlags(window.sessionStorage)
    expect(window.sessionStorage.getItem(setupRedirectFlag('store-a'))).toBeNull()
    expect(window.sessionStorage.getItem(setupRedirectFlag('store-b'))).toBeNull()
    expect(window.sessionStorage.getItem('pos:start-page')).toBe('1')
    window.sessionStorage.clear()
  })

  it('keys the session flag by store', () => {
    expect(setupRedirectFlag('store-a')).toBe('pos:setup-redirected:store-a')
    expect(setupRedirectFlag('store-a')).not.toBe(setupRedirectFlag('store-b'))
  })

  it('recognizes setup flow paths by prefix', () => {
    expect(isSetupFlowPath('/configuration/printers')).toBe(true)
    expect(isSetupFlowPath('/schedules')).toBe(true)
    expect(isSetupFlowPath('/orders')).toBe(false)
    expect(isSetupFlowPath('/setupx')).toBe(false)
  })
})

describe('task state and summary', () => {
  const steps = (overrides: Partial<StoreSetupStatus> = {}) => buildSetupSteps(status(overrides), { available: true, defaultPrinter: null })

  it('marks the partially filled store profile as in progress, the rest by done', () => {
    const byKey = Object.fromEntries(steps().map(step => [step.key, step.state]))
    expect(byKey).toMatchObject({ schedules: 'pending', categories: 'done', storeProfile: 'progress', printer: 'pending' })
  })

  it('labels actions by state', () => {
    expect([actionLabel('pending'), actionLabel('progress'), actionLabel('done')]).toEqual(['Configurar', 'Continuar', 'Revisar'])
    expect(actionLabel('done', true)).toBe('Editar')
  })

  it('says what the store profile is missing and links to the right editor', () => {
    const profile = (missing: Array<'logo' | 'phone' | 'address'>) => steps({
      steps: status().steps.map(step => (step.key === 'storeProfile' ? { ...step, count: 3 - missing.length, missing } : step))
    }).find(step => step.key === 'storeProfile')
    expect(profile(['address'])).toMatchObject({ detail: 'Falta: dirección', href: '/configuration/business?edit=info' })
    expect(profile(['logo', 'phone', 'address'])?.detail).toBe('Faltan: logo, teléfono y dirección. El logo se sube desde la portada de tu tienda.')
    expect(profile(['logo'])).toMatchObject({ href: '/configuration/business' })
  })

  it('tells the merchant the default schedule is always open and can stay or be edited', () => {
    const view = steps({
      steps: status().steps.map(step => (step.key === 'schedules' ? { ...step, done: true, count: 7, isDefault: true } : step))
    }).find(step => step.key === 'schedules')
    expect(view).toMatchObject({ done: true, state: 'done', isDefault: true })
    expect(view?.detail).toBe('Marcado como siempre abierto (24 h, todos los días). Puedes dejarlo así o editarlo.')
  })

  it('points to the first unfinished required task and counts what is left to sell', () => {
    const summary = summarizeSetup(steps())
    expect(summary).toMatchObject({ done: 1, total: 6, percent: 17, requiredRemaining: 2 })
    expect(summary.next?.key).toBe('schedules')
    expect(summary.message).toBe('Vas bien: te faltan 2 pasos para empezar a vender.')
  })

  it('moves to optional tasks once selling is possible', () => {
    const ready = steps({
      requiredComplete: true,
      steps: status().steps.map(step => (step.required ? { ...step, done: true } : step))
    })
    const summary = summarizeSetup(ready)
    expect(summary.next).toMatchObject({ key: 'storeProfile', required: false })
    expect(summary.message).toBe('Ya puedes vender. Completa lo opcional cuando quieras.')
  })

  it.each([
    [0, 6, 3, 'Empecemos: 3 pasos para empezar a vender.'],
    [2, 6, 1, 'Solo te falta un paso para empezar a vender.']
  ])('copy for %i done of %i with %i required left', (done, total, requiredRemaining, message) => {
    const list = Array.from({ length: total }, (_, index) => ({
      ...steps()[0], key: `k${index}` as never, required: index < 3, done: false, state: 'pending' as const
    }))
    let left = 3 - requiredRemaining
    let extra = done - left
    const shaped = list.map(step => {
      if (step.required && left > 0) { left -= 1; return { ...step, done: true, state: 'done' as const } }
      if (!step.required && extra > 0) { extra -= 1; return { ...step, done: true, state: 'done' as const } }
      return step
    })
    expect(summarizeSetup(shaped).message).toBe(message)
  })

  it('celebrates a fully configured store', () => {
    const all = steps().map(step => ({ ...step, done: true, state: 'done' as const }))
    expect(summarizeSetup(all)).toMatchObject({ percent: 100, next: null, message: 'Todo listo. Tu comercio está configurado por completo.' })
  })
})
