import {
  applyDraftChange,
  buildLegalSections,
  draftChanges,
  draftErrors,
  draftVatResponsible,
  type LegalProfileView,
  localToIso,
  scheduledVersionsCount,
  submissionErrors,
  supersededResult,
  supersededWarning,
  toDraft,
  toUpdateInput,
  versionStatusLabel,
  versionSummary
} from './legalProfile'

const view = (over: Partial<LegalProfileView> = {}): LegalProfileView => ({
  personType: 'NATURAL',
  documentType: 'CC',
  businessName: 'Tienda Pérez',
  tradeName: null,
  taxRegime: 'RESPONSABLE_IVA',
  isFranchise: false,
  incResponsible: null,
  vatResponsible: null,
  versions: [],
  ...over
})

const optionsOf = (personType: string, key: string): string[] =>
  buildLegalSections(personType)[0].fields.find(field => field.key === key)?.options?.map(option => option.value) ?? []

describe('perfil fiscal: borrador', () => {
  it('convierte el perfil vigente en valores del panel', () => {
    expect(toDraft(view({ taxRegime: 'REGIMEN_SIMPLE', vatResponsible: false, incResponsible: true, tradeName: 'La Tienda' })))
      .toEqual({ taxRegime: 'REGIMEN_SIMPLE', vatResponsible: 'false', incResponsible: 'true', exemptProducer: '', isFranchise: false, tradeName: 'La Tienda' })
    expect(toDraft(null)).toEqual({ taxRegime: '', vatResponsible: '', incResponsible: '', exemptProducer: '', isFranchise: false, tradeName: '' })
  })

  it('al salir del Régimen Simple la responsabilidad de IVA vuelve a "según el régimen"', () => {
    const draft = toDraft(view({ taxRegime: 'REGIMEN_SIMPLE', vatResponsible: false }))
    expect(applyDraftChange(draft, 'taxRegime', 'RESPONSABLE_IVA').vatResponsible).toBe('')
    expect(applyDraftChange(draft, 'isFranchise', true).vatResponsible).toBe('false')
  })

  it('responsable de IVA efectivo: lo declarado o el régimen', () => {
    expect(draftVatResponsible(toDraft(view({ taxRegime: 'REGIMEN_SIMPLE' })))).toBe(true)
    expect(draftVatResponsible(toDraft(view({ taxRegime: 'REGIMEN_SIMPLE', vatResponsible: false })))).toBe(false)
    expect(draftVatResponsible(toDraft(view({ taxRegime: 'NO_RESPONSABLE_IVA' })))).toBe(false)
  })
})

describe('perfil fiscal: opciones y reglas por tipo de persona', () => {
  it('persona jurídica no ve "no responsable de IVA" ni "no responsable de INC"', () => {
    expect(optionsOf('JURIDICA', 'taxRegime')).toEqual(['RESPONSABLE_IVA', 'REGIMEN_SIMPLE'])
    expect(optionsOf('JURIDICA', 'incResponsible')).toEqual(['', 'true'])
    expect(optionsOf('NATURAL', 'taxRegime')).toContain('NO_RESPONSABLE_IVA')
    expect(optionsOf('NATURAL', 'incResponsible')).toEqual(['', 'true', 'false'])
  })

  it('la responsabilidad de IVA solo se edita en el Régimen Simple', () => {
    const field = buildLegalSections('NATURAL')[0].fields.find(item => item.key === 'vatResponsible')
    expect(field?.disabledWhen?.({ taxRegime: 'RESPONSABLE_IVA' })).toBe(true)
    expect(field?.disabledWhen?.({ taxRegime: 'REGIMEN_SIMPLE' })).toBe(false)
  })

  it('replica los rechazos del back', () => {
    expect(draftErrors({ taxRegime: 'NO_RESPONSABLE_IVA', vatResponsible: '', incResponsible: '' }, 'JURIDICA'))
      .toContain('Una persona jurídica no puede ser no responsable de IVA')
    expect(draftErrors({ taxRegime: 'RESPONSABLE_IVA', vatResponsible: '', incResponsible: 'false' }, 'JURIDICA'))
      .toContain('Una persona jurídica siempre es responsable del impuesto al consumo')
    expect(draftErrors({ taxRegime: 'RESPONSABLE_IVA', vatResponsible: 'false', incResponsible: '' }, 'NATURAL'))
      .toContain('La responsabilidad de IVA declarada no coincide con el régimen tributario')
    expect(draftErrors({ taxRegime: '', vatResponsible: '', incResponsible: '' }, 'NATURAL')).toContain('Elige el régimen tributario')
    expect(draftErrors({ taxRegime: 'REGIMEN_SIMPLE', vatResponsible: 'false', incResponsible: 'false', tradeName: 'x' }, 'NATURAL')).toEqual([])
    expect(draftErrors({ taxRegime: 'REGIMEN_SIMPLE', vatResponsible: 'false', incResponsible: '' }, 'JURIDICA')).toEqual([])
  })
})

describe('perfil fiscal: confirmación y envío', () => {
  it('lista solo lo que cambió, con antes y después', () => {
    const current = view()
    expect(draftChanges(current, toDraft(current))).toEqual([])
    const draft = { ...toDraft(current), taxRegime: 'REGIMEN_SIMPLE', vatResponsible: 'false', tradeName: '  La Tienda ' }
    expect(draftChanges(current, draft)).toEqual([
      { key: 'taxRegime', label: 'Régimen tributario', from: 'Responsable de IVA', to: 'Régimen Simple de Tributación (RST)' },
      { key: 'vatResponsible', label: 'Responsable de IVA', from: 'Según el régimen', to: 'No' },
      { key: 'tradeName', label: 'Nombre comercial', from: 'Sin nombre comercial', to: 'La Tienda' }
    ])
  })

  it('el nombre comercial con solo espacios no cuenta como cambio', () => {
    expect(draftChanges(view(), { ...toDraft(view()), tradeName: '   ' })).toEqual([])
  })

  it('exige motivo y, si se programa, una fecha futura', () => {
    const now = new Date('2026-12-05T15:00:00Z')
    expect(submissionErrors('  ', false, '', now)).toEqual(['Escribe el motivo del cambio'])
    expect(submissionErrors('RUT', true, '', now)).toEqual(['Elige la fecha y la hora en que empieza a regir'])
    expect(submissionErrors('RUT', true, '2020-01-01T10:00', now)).toEqual(['La fecha de vigencia debe ser futura'])
    expect(submissionErrors('RUT', true, '2030-01-01T10:00', now)).toEqual([])
    expect(submissionErrors('x'.repeat(256), false, '', now)).toEqual(['El motivo no puede superar 255 caracteres'])
  })

  it('arma la entrada de la mutación; fuera del Simple no envía responsabilidad de IVA', () => {
    expect(toUpdateInput({ taxRegime: 'REGIMEN_SIMPLE', vatResponsible: 'false', incResponsible: 'true', isFranchise: false, tradeName: ' La Tienda ' }, ' RUT ', null))
      .toEqual({ taxRegime: 'REGIMEN_SIMPLE', isFranchise: false, tradeName: 'La Tienda', incResponsible: true, vatResponsible: false, exemptProducer: null, effectiveFrom: null, reason: 'RUT' })
    expect(toUpdateInput({ taxRegime: 'RESPONSABLE_IVA', vatResponsible: 'false', incResponsible: '', isFranchise: true, tradeName: '' }, 'RUT', '2030-01-01T15:00:00.000Z'))
      .toEqual({ taxRegime: 'RESPONSABLE_IVA', isFranchise: true, tradeName: null, incResponsible: null, vatResponsible: null, exemptProducer: null, effectiveFrom: '2030-01-01T15:00:00.000Z', reason: 'RUT' })
  })

  it('convierte la fecha local a ISO y rechaza valores vacíos o inválidos', () => {
    expect(localToIso('')).toBeNull()
    expect(localToIso('no-es-fecha')).toBeNull()
    expect(localToIso('2030-01-01T10:00')).toBe(new Date('2030-01-01T10:00').toISOString())
  })
})

describe('perfil fiscal: productor de bienes exentos (C3)', () => {
  it('se edita, se confirma y se envía como tres estados', () => {
    const current = view({ exemptProducer: null })
    const draft = { ...toDraft(current), exemptProducer: 'false' }
    expect(draftChanges(current, draft)).toEqual([{ key: 'exemptProducer', label: 'Productor de bienes exentos', from: 'Sin declarar', to: 'No' }])
    expect(toUpdateInput(draft, 'Minorista', null).exemptProducer).toBe(false)
    expect(toUpdateInput({ ...draft, exemptProducer: 'true' }, 'Productor', null).exemptProducer).toBe(true)
    expect(optionsOf('JURIDICA', 'exemptProducer')).toEqual(['', 'true', 'false'])
  })

  it('aparece en el resumen de la versión', () => {
    expect(versionSummary({ stpvId: '1', effectiveFrom: '', reason: '', taxRegime: 'RESPONSABLE_IVA', isFranchise: false, exemptProducer: false }))
      .toBe('Responsable de IVA · no productor de exentos')
  })
})

describe('perfil fiscal: historial', () => {
  it('etiqueta el estado y resume la versión', () => {
    expect(['CURRENT', 'SCHEDULED', 'PAST', 'REPLACED', null].map(versionStatusLabel)).toEqual(['Vigente', 'Programado', 'Anterior', 'Cancelado', 'Sin estado'])
    expect(versionSummary({ stpvId: '1', effectiveFrom: '', reason: '', taxRegime: 'REGIMEN_SIMPLE', isFranchise: true, vatResponsible: false, incResponsible: true }))
      .toBe('Régimen Simple de Tributación (RST) · no responsable de IVA · responsable de INC · franquicia')
  })
})

describe('perfil fiscal: cambios programados que anula un cambio inmediato', () => {
  const version = (stpvId: string, status: string) => ({ stpvId, effectiveFrom: '2030-01-01T15:00:00.000Z', reason: 'r', taxRegime: 'REGIMEN_SIMPLE', isFranchise: false, status })

  it('cuenta solo las versiones programadas', () => {
    expect(scheduledVersionsCount([])).toBe(0)
    expect(scheduledVersionsCount([version('a', 'SCHEDULED'), version('b', 'CURRENT'), version('c', 'REPLACED'), version('d', 'SCHEDULED')])).toBe(2)
  })

  it('el aviso y el resultado dicen cuántos, en singular y plural', () => {
    expect(supersededWarning(1)).toBe('Si aplicas el cambio ahora, se anulará 1 cambio programado pendiente.')
    expect(supersededWarning(3)).toBe('Si aplicas el cambio ahora, se anularán 3 cambios programados pendientes.')
    expect(supersededResult(1)).toBe('Se anuló 1 cambio programado pendiente.')
    expect(supersededResult(2)).toBe('Se anularon 2 cambios programados pendientes.')
  })
})
