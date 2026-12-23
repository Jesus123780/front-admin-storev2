import { looksLikeUrl, parseProductLink } from './productLink'

const STORE = '4220abe5-fe49-4069-824d-da32578b06a1'
const PRODUCT = 'a88c8a58-8c3f-41f4-9ec7-96fa1af5c690'

describe('parseProductLink', () => {
  it('lee el enlace de producto sin importar el origen', () => {
    const expected = { storeId: STORE, productId: PRODUCT }
    expect(parseProductLink(`https://192.168.10.10:3443/dashboard/Remo-comidas/${STORE}?food=${PRODUCT}`)).toEqual(expected)
    expect(parseProductLink(`http://localhost:3000/dashboard/Remo%20comidas/${STORE}?food=${PRODUCT}&x=1`)).toEqual(expected)
    expect(parseProductLink(`/dashboard/Remo-comidas/${STORE}?food=${PRODUCT}`)).toEqual(expected)
    expect(parseProductLink(`  https://tienda.example/dashboard/t/${STORE}?food=${PRODUCT}\n`)).toEqual(expected)
  })

  it('rechaza lo que no es un enlace de producto', () => {
    for (const text of [
      '', '7707382603685', 'hola', 'https://example.com', `https://x.test/dashboard/t/${STORE}`,
      `https://x.test/otra/t/${STORE}?food=${PRODUCT}`, `https://x.test/dashboard/${STORE}?food=${PRODUCT}`,
      `https://x.test/dashboard/t/${STORE}/extra?food=${PRODUCT}`, `javascript:alert(1)//dashboard/t/${STORE}?food=${PRODUCT}`,
      `https://x.test/dashboard/t/${STORE}?food=<script>`, `https://x.test/dashboard/t/..%2F..?food=${PRODUCT}`,
      `https://x.test/dashboard/t/${STORE}?food=${'a'.repeat(65)}`, `https://x.test/dashboard/t/%E0%A4%A?food=${PRODUCT}`,
      `https://x.test/dashboard/t/${STORE}?food=${PRODUCT}${'&y=1'.repeat(200)}`
    ]) {
      expect([text, parseProductLink(text)]).toEqual([text, null])
    }
  })
})

describe('looksLikeUrl', () => {
  it('distingue direcciones web de códigos', () => {
    expect(looksLikeUrl('https://example.com/x')).toBe(true)
    expect(looksLikeUrl(' HTTP://example.com')).toBe(true)
    expect(looksLikeUrl('7707382603685')).toBe(false)
    expect(looksLikeUrl('PRD-001')).toBe(false)
  })
})
