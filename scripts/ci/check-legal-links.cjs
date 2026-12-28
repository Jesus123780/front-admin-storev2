/**
 * Release gate: the terms and the privacy policy the app links to must be published. Without them the app does not
 * let anyone finish the registration, so such a version must not go out.
 *
 *   NEXT_PUBLIC_TERMS_URL=… NEXT_PUBLIC_PRIVACY_URL=… node scripts/ci/check-legal-links.cjs
 */
const LINKS = { NEXT_PUBLIC_TERMS_URL: 'términos', NEXT_PUBLIC_PRIVACY_URL: 'política de privacidad' }
/** Notice of pos-landing/src/layouts/Document.astro while holder data is missing. */
const DRAFT_NOTICE = 'Borrador sin publicar'
const LOCAL = ['localhost', '127.0.0.1', '[::1]']

const problemOf = async (value, fetchPage) => {
  if (!value || !value.trim()) { return 'está vacía o no existe' }
  let url
  try { url = new URL(value.trim()) } catch { return 'no es una dirección válida' }
  if (url.protocol !== 'https:' || LOCAL.includes(url.hostname) || url.hostname.endsWith('.invalid') || url.username || url.password) {
    return 'debe ser una dirección https pública'
  }
  try {
    const response = await fetchPage(url, { signal: AbortSignal.timeout(20_000) })
    if (!response.ok) { return `responde HTTP ${response.status}` }
    if ((await response.text()).includes(DRAFT_NOTICE)) { return 'muestra un borrador' }
  } catch { return 'no responde' }
  return null
}

const checkLegalLinks = async (env, fetchPage = fetch) => {
  const problems = []
  for (const [name, label] of Object.entries(LINKS)) {
    const problem = await problemOf(env[name], fetchPage)
    if (problem) { problems.push(`La variable ${name} (${label}) ${problem}.`) }
  }
  const [terms, privacy] = Object.keys(LINKS).map(name => (env[name] ?? '').trim())
  if (terms && terms === privacy) { problems.push('Los términos y la política de privacidad no pueden ser la misma página.') }
  return problems
}

module.exports = { checkLegalLinks }

if (require.main === module) {
  checkLegalLinks(process.env).then(problems => {
    for (const problem of problems) { console.error(`::error::${problem}`) }
    process.exitCode = problems.length > 0 ? 1 : 0
  })
}
