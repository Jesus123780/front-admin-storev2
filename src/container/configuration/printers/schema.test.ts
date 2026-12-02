import {
  assignmentSections, assignmentValues, changeToInput, customizedKeys, deviceSections, deviceSectionsFor, deviceValues, displayName,
  errorText, type PrinterDevice, type PrinterOverview,
requireMutationData, resetToInput, testResultMessage
} from './schema'

const device: PrinterDevice = {
  name: 'Xprinter_USB_Printer_Port', alias: null, transport: 'cups', description: 'Xprinter', protocol: 'escpos', model: 'escpos-generic',
  state: 'ready', reasons: [], isSystemDefault: true, isConfiguredDefault: false, eligible: true, listed: true, roles: [],
  configuredKeys: ['widthDots', 'unicodeFont'], provenance: [{ key: 'widthDots', source: 'configured' }],
  profile: { widthDots: 576, codePage: 'cp850', codePageId: 2, cut: 'full', cutFeed: 3, autoCut: 'if-missing', drawer: false, raster: 'gs-v0', qr: 'native', kanjiOff: true, dither: 'threshold', threshold: 128 }
}

describe('printer settings schema', () => {
  it('maps the profile to panel values (select values are strings, toggles booleans)', () => {
    expect(deviceValues(device)).toMatchObject({ alias: '', widthDots: '576', cut: 'full', cutFeed: 3, autoCut: true, kanjiOff: true, qr: 'native', drawer: false })
  })
  it('converts panel changes to typed GraphQL input', () => {
    expect(changeToInput('P', 'widthDots', '384')).toEqual({ name: 'P', profile: { widthDots: 384 } })
    expect(changeToInput('P', 'cutFeed', '4')).toEqual({ name: 'P', profile: { cutFeed: 4 } })
    expect(changeToInput('P', 'autoCut', false)).toEqual({ name: 'P', profile: { autoCut: 'never' } })
    expect(changeToInput('P', 'drawer', true)).toEqual({ name: 'P', profile: { drawer: true } })
    expect(changeToInput('P', 'alias', 'Caja')).toEqual({ name: 'P', alias: 'Caja' })
  })
  it('reset: alias is cleared, profile keys go back to detected values', () => {
    expect(resetToInput('P', ['alias', 'widthDots'])).toEqual({ name: 'P', alias: '', resetKeys: ['widthDots'] })
    expect(resetToInput('P', ['qr'])).toEqual({ name: 'P', resetKeys: ['qr'] })
  })
  it('customized keys only include editable ones', () => {
    expect(customizedKeys(device)).toEqual(['widthDots'])
    expect(customizedKeys({ ...device, alias: 'Caja' })).toEqual(['alias', 'widthDots'])
  })
  it('every panel field maps to a profile key or the alias', () => {
    const keys = deviceSections.flatMap(s => s.fields.map(f => f.key))
    for (const key of keys) {expect(Object.keys(deviceValues(device))).toContain(key)}
  })
  it('assignments only offer compatible printers plus "automatic"', () => {
    const overview: PrinterOverview = { available: true, driverErrors: [], roles: [{ role: 'kitchen', printer: 'Cocina' }], defaultPrinter: null, devices: [device, { ...device, name: 'Office', eligible: false }] }
    const [section] = assignmentSections(overview.devices)
    expect(section.fields.map(f => f.key)).toEqual(['defaultPrinter', 'role:receipt', 'role:kitchen'])
    expect(section.fields[0].options!.map(o => o.value)).toEqual(['', 'Xprinter_USB_Printer_Port'])
    expect(assignmentValues(overview)).toEqual({ defaultPrinter: '', 'role:receipt': '', 'role:kitchen': 'Cocina' })
  })
  it('messages never claim success when the result is uncertain', () => {
    expect(testResultMessage({ success: false, uncertain: true })).toMatch(/Revisa el papel/)
    expect(testResultMessage({ success: false, code: 'PRINTER_STOPPED', uncertain: false })).toMatch(/pausa/)
    expect(displayName({ name: 'X', alias: 'Caja' })).toBe('Caja')
  })
  it('a stale assigned printer stays visible as "No disponible" instead of a false "Automática"', () => {
    const devices = [device, { ...device, name: 'Office', eligible: false }]
    const values = { defaultPrinter: 'Vieja', 'role:receipt': '', 'role:kitchen': 'Cocina' }
    const [section] = assignmentSections(devices, values)
    expect(section.fields[0].options).toEqual([
      { label: 'Automática (la primera disponible)', value: '' },
      { label: 'Xprinter_USB_Printer_Port', value: 'Xprinter_USB_Printer_Port' },
      { label: 'No disponible: Vieja', value: 'Vieja' }
    ])
    expect(section.fields[1].options).toEqual([
      { label: 'Usar la predeterminada', value: '' },
      { label: 'Xprinter_USB_Printer_Port', value: 'Xprinter_USB_Printer_Port' }
    ])
    expect(section.fields[2].options!.at(-1)).toEqual({ label: 'No disponible: Cocina', value: 'Cocina' })
    // An assigned printer that exists but is not compatible is not offered as a normal option either.
    expect(assignmentSections(devices, { defaultPrinter: 'Office' })[0].fields[0].options!.at(-1)).toEqual({ label: 'No disponible: Office', value: 'Office' })
  })
  it('role selects say "Usar la predeterminada"; only the default printer says "Automática"', () => {
    const [section] = assignmentSections([device])
    expect(section.fields.map(f => f.options![0].label)).toEqual(['Automática (la primera disponible)', 'Usar la predeterminada', 'Usar la predeterminada'])
    expect(section.fields[1].description).not.toMatch(/Automática/)
  })
  it('device selects keep an out-of-list stored value visible (widthDots, codePage)', () => {
    const fields = (v: Record<string, unknown>) => deviceSectionsFor(deviceValues({ ...device, profile: { ...device.profile, ...v } })).flatMap(s => s.fields)
    const width = (v: Record<string, unknown>) => fields(v).find(f => f.key === 'widthDots')!.options!
    expect(width({ widthDots: 432 })).toHaveLength(4)
    expect(width({ widthDots: 432 }).at(-1)).toEqual({ label: 'Actual: 432 puntos', value: '432' })
    expect(width({ widthDots: 576 })).toEqual(deviceSections[1].fields[0].options)
    expect(fields({ codePage: 'cp866' }).find(f => f.key === 'codePage')!.options!.at(-1)).toEqual({ label: 'Actual: cp866', value: 'cp866' })
  })
  it('requireMutationData throws on GraphQL errors or a missing field, returns the payload otherwise', () => {
    expect(() => requireMutationData({ errors: [{ message: 'Sin permiso' }], data: null }, 'assignPrinterRole')).toThrow('Sin permiso')
    expect(() => requireMutationData({ data: { assignPrinterRole: null } }, 'assignPrinterRole')).toThrow(/no confirmó/)
    expect(() => requireMutationData({ data: null }, 'refreshPrinters')).toThrow(/no confirmó/)
    expect(requireMutationData({ data: { printTestTicket: { success: false } } }, 'printTestTicket')).toEqual({ success: false })
  })
  it('errorText hides network details', () => {
    expect(errorText(Object.assign(new Error('Failed to fetch'), { networkError: new Error('Failed to fetch') }))).toBe('No hay conexión con el servidor de impresión. Intenta de nuevo.')
    expect(errorText(new Error('La impresora no existe'))).toBe('La impresora no existe')
    expect(errorText('x')).toBe('Error inesperado')
  })
  it('roles do not offer an unlisted (virtual) printer; the default printer does', () => {
    const virtual = { ...device, name: 'Virtual', listed: false }
    const [section] = assignmentSections([device, virtual])
    expect(section.fields[0].options!.map(o => o.value)).toEqual(['', 'Xprinter_USB_Printer_Port', 'Virtual'])
    expect(section.fields[1].options!.map(o => o.value)).toEqual(['', 'Xprinter_USB_Printer_Port'])
    // A role already pointing to it stays visible (withCurrent) so the user can switch away.
    expect(assignmentSections([device, virtual], { 'role:kitchen': 'Virtual' })[0].fields[2].options!.at(-1)).toEqual({ label: 'No disponible: Virtual', value: 'Virtual' })
  })
})
