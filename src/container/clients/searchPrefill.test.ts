import { clientPrefillFromSearch } from './searchPrefill'

describe('clientPrefillFromSearch', () => {
  it.each([
    ['', null],
    ['   ', null],
    ['ana@correo.com', null],
    ['3001234567', { clientNumber: '3001234567' }],
    ['+57 300 123 4567', { clientNumber: '+57 300 123 4567' }],
    ['34534533453453', { ccClient: '34534533453453' }],
    ['1.023.456', { ccClient: '1.023.456' }],
    ['AB12345', { ccClient: 'AB12345' }],
    ['maría', { clientName: 'maría' }],
    ['  Juan   Pérez ', { clientName: 'Juan', clientLastName: 'Pérez' }],
    ['Ana María Gómez', { clientName: 'Ana', clientLastName: 'María Gómez' }],
    ['Juan Carlos Pérez Gómez', { clientName: 'Juan Carlos', clientLastName: 'Pérez Gómez' }],
    ['juan 123', null],
    ['1'.repeat(31), null]
  ])('%j → %j', (term, expected) => {
    expect(clientPrefillFromSearch(term)).toEqual(expected)
  })
})
