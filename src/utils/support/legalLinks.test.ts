import { legalLinks, publishedUrl } from './legalLinks'

describe('direcciones legales', () => {
  it.each([undefined, null, '', '  ', '#', '/terminos', 'http://sitio.co/terminos', 'https://localhost/terminos', 'https://sitio.invalid/terminos', 'https://u:p@sitio.co/terminos', 'javascript:alert(1)'])(
    '%p no es un documento publicado', value => { expect(publishedUrl(value)).toBeNull() })

  it('hacen falta las dos', () => {
    const { NEXT_PUBLIC_TERMS_URL: terms, NEXT_PUBLIC_PRIVACY_URL: privacy } = process.env
    process.env.NEXT_PUBLIC_TERMS_URL = 'https://sitio.co/terminos'
    delete process.env.NEXT_PUBLIC_PRIVACY_URL
    expect(legalLinks()).toBeNull()
    process.env.NEXT_PUBLIC_PRIVACY_URL = 'https://sitio.co/privacidad'
    expect(legalLinks()).toEqual({ terms: 'https://sitio.co/terminos', privacy: 'https://sitio.co/privacidad' })
    if (terms === undefined) {delete process.env.NEXT_PUBLIC_TERMS_URL} else {process.env.NEXT_PUBLIC_TERMS_URL = terms}
    if (privacy === undefined) {delete process.env.NEXT_PUBLIC_PRIVACY_URL} else {process.env.NEXT_PUBLIC_PRIVACY_URL = privacy}
  })
})
