import { canEditProductFromPos } from './catalog-permissions'

const buildAccess = (allowed: Record<string, boolean>): { can: jest.Mock, canOperation: jest.Mock } => ({
  can: jest.fn((view: string, action: string = 'read') => allowed[`${view}:${action}`] === true),
  // Simula el catálogo RBAC sin cargar: canOperation permite lo desconocido.
  canOperation: jest.fn(() => true)
})

describe('canEditProductFromPos', () => {
  it('sin products/update no muestra la insignia aunque canOperation permita', () => {
    const access = buildAccess({ 'products:read': true })
    expect(canEditProductFromPos(access)).toBe(false)
    expect(access.can).toHaveBeenCalledWith('products', 'update')
  })

  it('con products/update (lo que exige /products/edit) la muestra', () => {
    expect(canEditProductFromPos(buildAccess({ 'products:update': true }))).toBe(true)
  })
})
