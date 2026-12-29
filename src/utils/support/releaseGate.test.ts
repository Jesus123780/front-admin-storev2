import { readFileSync } from 'fs'
import { join } from 'path'

import { checkLegalLinks } from '../../../scripts/ci/check-legal-links.cjs'

const ENV = { NEXT_PUBLIC_TERMS_URL: 'https://sitio.co/terminos', NEXT_PUBLIC_PRIVACY_URL: 'https://sitio.co/privacidad' }
const page = (text: string, status = 200) => jest.fn(() => Promise.resolve({ ok: status < 400, status, text: () => Promise.resolve(text) }))

describe('la publicación exige los documentos legales', () => {
  it('con las dos páginas publicadas pasa', async () => {
    expect(await checkLegalLinks(ENV, page('Términos'))).toEqual([])
  })

  it('sin variables, o con direcciones que no sirven, falla y las nombra', async () => {
    const fetchPage = page('x')
    expect(await checkLegalLinks({}, fetchPage)).toEqual([expect.stringContaining('NEXT_PUBLIC_TERMS_URL'), expect.stringContaining('NEXT_PUBLIC_PRIVACY_URL')])
    expect(await checkLegalLinks({ NEXT_PUBLIC_TERMS_URL: '#', NEXT_PUBLIC_PRIVACY_URL: 'http://sitio.co' }, fetchPage)).toHaveLength(2)
    expect(fetchPage).not.toHaveBeenCalled()
  })

  it('una página caída, inexistente o en borrador no cuenta como publicada', async () => {
    expect(await checkLegalLinks(ENV, page('', 404))).toHaveLength(2)
    expect(await checkLegalLinks(ENV, page('<strong>Borrador sin publicar.</strong>'))).toHaveLength(2)
    expect(await checkLegalLinks(ENV, jest.fn(() => Promise.reject(new Error('red'))))).toHaveLength(2)
  })

  it('la misma página no vale por los dos documentos', async () => {
    expect(await checkLegalLinks({ ...ENV, NEXT_PUBLIC_PRIVACY_URL: ENV.NEXT_PUBLIC_TERMS_URL }, page('Términos'))).toEqual([expect.stringContaining('misma página')])
  })

  it('release.yml la ejecuta antes de compilar y entrega las direcciones a la compilación', () => {
    const workflow = readFileSync(join(process.cwd(), '.github/workflows/release.yml'), 'utf8')
    const preflight = workflow.slice(workflow.indexOf('  preflight:'), workflow.indexOf('  windows:'))
    expect(preflight).toContain('node scripts/ci/check-legal-links.cjs')
    // Una etiqueta publica: nunca puede continuar tras el fallo.
    expect(preflight).toContain("continue-on-error: ${{ github.ref_type != 'tag' }}")
    const env = workflow.slice(0, workflow.indexOf('\njobs:'))
    for (const name of Object.keys(ENV)) {expect(env).toContain(`${name}: \${{ vars.${name} }}`)}
    expect(workflow.match(/npm run check:legal-bundle/g)).toHaveLength(2)
    const nextConfig = readFileSync(join(process.cwd(), 'next.config.mjs'), 'utf8')
    for (const name of Object.keys(ENV)) {expect(nextConfig).toContain(`${name}: process.env.${name}`)}
  })
})
