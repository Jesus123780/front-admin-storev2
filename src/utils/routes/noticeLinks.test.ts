import {
  forgetFinishedModal, noticeLink, publishLinkAccess, usableLink, withSaleLink
} from './noticeLinks'

afterEach(() => { publishLinkAccess(null) })

describe('usableLink', () => {
  it('quita el enlace si la persona no puede abrir esa pantalla', () => {
    const canOpen = jest.fn((views: string[]) => !views.includes('suppliers') && !views.includes('purchases'))
    publishLinkAccess(canOpen)

    expect(usableLink(noticeLink.payables('s1'), '/dashboard')).toBeNull()
    expect(canOpen).toHaveBeenCalled()
    expect(usableLink(noticeLink.sale('T-1'), '/dashboard')).toEqual({ text: 'Ver venta', href: '/orders/T-1' })
  })

  it('pide la acción de la pantalla: editar un producto exige modificar, no solo ver', () => {
    publishLinkAccess((_views, action) => action === 'read')
    expect(usableLink(noticeLink.product('p1'), '/')).toBeNull()
    expect(usableLink(noticeLink.sale('T-1'), '/')).not.toBeNull()
  })

  it('quita el enlace a la pantalla en la que ya está', () => {
    expect(usableLink(noticeLink.product('p1'), '/products/edit?pId=p1')).toBeNull()
    expect(usableLink(noticeLink.product('p1'), '/products/edit?pId=p2')).not.toBeNull()
  })

  it('sin permisos cargados lo deja: la pantalla de destino los comprueba', () => {
    expect(usableLink(noticeLink.product('p1'), '/')).toEqual({ text: 'Ver producto', href: '/products/edit?pId=p1' })
    expect(usableLink(null, '/')).toBeNull()
  })

  it('codifica los identificadores y no toca enlaces externos', () => {
    expect(noticeLink.sale('A/1 b').href).toBe('/orders/A%2F1%20b')
    const external = { text: 'Ayuda', href: 'https://ejemplo.test' }
    expect(usableLink(external, '/')).toBe(external)
  })
})

describe('withSaleLink', () => {
  it('enlaza la venta del aviso y deja los demás como están', () => {
    expect(withSaleLink({ title: 'Éxito', saleReference: 'T-1' })).toEqual({ title: 'Éxito', link: { text: 'Ver venta', href: '/orders/T-1' } })
    expect(withSaleLink({ title: 'Sin stock' })).toEqual({ title: 'Sin stock' })
  })
})

describe('forgetFinishedModal', () => {
  const after = (from: string, href: string) => {
    window.history.replaceState({ __NA: true }, '', from)
    forgetFinishedModal(href)
    expect(window.history.state).toEqual({ __NA: true })

    return window.location.pathname + window.location.search
  }

  it('quita el modal de producto y conserva lo demás', () => {
    expect(after('/dashboard/a/b?product=true&food=p1&tab=2', '/products/edit?pId=p1')).toBe('/dashboard/a/b?tab=2')
  })

  it('al crear un producto conserva el borrador en curso', () => {
    expect(after('/products/create?food=p1&saleOpen=true', '/orders/T-1')).toBe('/products/create?food=p1')
  })

  it('cierra el punto de venta solo al ir a la venta registrada', () => {
    expect(after('/dashboard?saleOpen=true', '/orders/T-1')).toBe('/dashboard')
    expect(after('/dashboard?saleOpen=true', '/products/edit?pId=p1')).toBe('/dashboard?saleOpen=true')
    expect(after('/orders?sale=T-9', '/orders/T-1')).toBe('/orders?sale=T-9')
  })
})
