import {
 buildPaginationItems, isValidClientDateRange, resolveClientDateRange, toCalendarDay, toDateBoundaries 
} from './filters'
import {
 clientFullName, clientInitials, clientTenureLabel 
} from './format'
import { clientsPath, parseClientRouteStatus } from './route'
import {
 type ClientFormValues,hasClientChanges, normalizeClientText, validateClientForm 
} from './validation'

const base: ClientFormValues = {
  clientName: 'Ana',
  clientLastName: 'Gómez',
  ClientAddress: 'Mesa 4',
  clientNumber: '300 123 4567',
  ccClient: '12345',
  gender: 1
}

describe('rutas de clientes', () => {
  it('acepta solo active e inactive y construye rutas canónicas', () => {
    expect(parseClientRouteStatus('active')).toBe('active')
    expect(parseClientRouteStatus('inactive')).toBe('inactive')
    expect(parseClientRouteStatus('deleted')).toBeNull()
    expect(parseClientRouteStatus('ACTIVE')).toBeNull()
    expect(parseClientRouteStatus(null)).toBeNull()
    expect(clientsPath('active')).toBe('/clients/active')
    expect(clientsPath('inactive')).toBe('/clients/inactive')
  })
})

describe('filtro de fecha de registro', () => {
  const now = new Date(2026, 11, 5, 15, 30) // 5 dic 2026, hora local

  it('"Todas las fechas" no envía rango', () => {
    expect(resolveClientDateRange('all', null, now)).toBeNull()
  })

  it('calcula rangos inclusivos en días locales', () => {
    expect(resolveClientDateRange('today', null, now)).toEqual({ start: '2026-12-05', end: '2026-12-05' })
    expect(resolveClientDateRange('last7', null, now)).toEqual({ start: '2026-11-29', end: '2026-12-05' })
    expect(resolveClientDateRange('last30', null, now)).toEqual({ start: '2026-11-06', end: '2026-12-05' })
    expect(resolveClientDateRange('thisMonth', null, now)).toEqual({ start: '2026-12-01', end: '2026-12-05' })
  })

  it('valida el rango personalizado: ambos días y en orden', () => {
    expect(isValidClientDateRange({ start: '2026-12-02', end: '2026-12-05' })).toBe(true)
    expect(isValidClientDateRange({ start: '2026-12-06', end: '2026-12-05' })).toBe(false)
    expect(isValidClientDateRange(null)).toBe(false)
  })

  it('convierte el rango a límites ISO de inicio y fin del día local', () => {
    const { fromDate, toDate } = toDateBoundaries({ start: '2026-12-05', end: '2026-12-05' })
    expect(new Date(fromDate).getHours()).toBe(0)
    expect(new Date(toDate).getHours()).toBe(23)
    expect(new Date(toDate).getMinutes()).toBe(59)
    expect(toCalendarDay(new Date(2026, 0, 9))).toBe('2026-01-09')
  })
})

describe('paginación', () => {
  it('muestra todas las páginas cuando son pocas', () => {
    expect(buildPaginationItems(1, 3)).toEqual([1, 2, 3])
  })

  it('compacta con separadores y conserva primera y última página', () => {
    expect(buildPaginationItems(1, 12)).toEqual([1, 2, '…', 12])
    expect(buildPaginationItems(6, 12)).toEqual([1, '…', 5, 6, 7, '…', 12])
    expect(buildPaginationItems(12, 12)).toEqual([1, '…', 11, 12])
  })
})

describe('validación del formulario de cliente', () => {
  it('acepta un cliente válido', () => {
    expect(validateClientForm(base)).toEqual({})
  })

  it('exige nombre tras normalizar espacios', () => {
    expect(validateClientForm({ ...base, clientName: '   ' }).clientName).toMatch(/obligatorio/)
  })

  it('rechaza teléfono con letras y documento con espacios', () => {
    const errors = validateClientForm({ ...base, clientNumber: '300-abc', ccClient: '1 2' })
    expect(errors.clientNumber).toBeDefined()
    expect(errors.ccClient).toBeDefined()
  })

  it('rechaza textos que exceden el límite de backend', () => {
    expect(validateClientForm({ ...base, clientLastName: 'x'.repeat(101) }).clientLastName).toMatch(/100/)
    expect(validateClientForm({ ...base, ClientAddress: 'x'.repeat(501) }).ClientAddress).toMatch(/500/)
  })

  it('rechaza caracteres de control', () => {
    expect(validateClientForm({ ...base, clientName: 'Ana\u0007' }).clientName).toBeDefined()
  })
})

describe('detección de cambios reales', () => {
  it('ignora diferencias solo de espacios', () => {
    expect(hasClientChanges(base, { ...base, clientName: '  Ana  ', clientLastName: 'Gómez ' })).toBe(false)
    expect(normalizeClientText('  a   b ')).toBe('a b')
  })

  it('detecta cambios de contenido y de género', () => {
    expect(hasClientChanges(base, { ...base, clientName: 'Ana B' })).toBe(true)
    expect(hasClientChanges(base, { ...base, gender: 0 })).toBe(true)
  })
})

describe('ficha de cliente: datos derivados', () => {
  const now = new Date('2026-12-05T12:00:00Z')

  it('calcula la antigüedad desde la fecha de registro', () => {
    expect(clientTenureLabel('2026-12-05T08:00:00Z', now)).toBe('Registrado hoy')
    expect(clientTenureLabel('2026-12-04T08:00:00Z', now)).toBe('Hace 1 día')
    expect(clientTenureLabel('2026-11-20T12:00:00Z', now)).toBe('Hace 15 días')
    expect(clientTenureLabel('2026-10-01T12:00:00Z', now)).toBe('Hace 2 meses')
    expect(clientTenureLabel('2024-11-01T12:00:00Z', now)).toBe('Hace 2 años')
  })

  it('no inventa antigüedad sin fecha válida o con fecha futura', () => {
    expect(clientTenureLabel(null, now)).toBeNull()
    expect(clientTenureLabel('no-fecha', now)).toBeNull()
    expect(clientTenureLabel('2027-01-01T00:00:00Z', now)).toBeNull()
  })

  it('arma iniciales y nombre completo con datos parciales', () => {
    expect(clientInitials('ana', 'gómez')).toBe('AG')
    expect(clientInitials('  luis ', null)).toBe('L')
    expect(clientInitials(null, null)).toBe('?')
    expect(clientFullName('Ana', null)).toBe('Ana')
    expect(clientFullName(null, null)).toBe('Sin nombre')
  })
})
