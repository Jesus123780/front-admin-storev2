import { createHash } from 'node:crypto'

import { sha256 } from './sha256'

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex')
const encode = (text: string) => new TextEncoder().encode(text)

describe('sha256 fallback', () => {
  it('matches the FIPS 180-4 test vectors', () => {
    expect(hex(sha256(encode('')))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
    expect(hex(sha256(encode('abc')))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    expect(hex(sha256(encode('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'))))
      .toBe('248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1')
  })

  it('matches node:crypto across block boundaries and unicode', () => {
    for (const length of [1, 55, 56, 63, 64, 65, 119, 120, 1000]) {
      const text = 'ñ'.repeat(length)
      expect(hex(sha256(encode(text)))).toBe(createHash('sha256').update(text).digest('hex'))
    }
  })
})
