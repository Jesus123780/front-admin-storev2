import { gtmBootScript, gtmContainerId } from './gtm'

describe('Google Tag Manager opcional', () => {
  it('sin identificador (modo local) no hay contenedor', () => {
    expect(gtmContainerId(undefined)).toBeNull()
    expect(gtmContainerId('')).toBeNull()
  })

  it('ignora identificadores mal formados o con código', () => {
    expect(gtmContainerId("GTM-1');alert(1);//")).toBeNull()
    expect(gtmContainerId('UA-123')).toBeNull()
  })

  it('con un identificador válido genera el script con ese contenedor', () => {
    expect(gtmContainerId(' GTM-59SFH7N ')).toBe('GTM-59SFH7N')
    expect(gtmBootScript('GTM-59SFH7N')).toContain('"GTM-59SFH7N"')
  })
})
