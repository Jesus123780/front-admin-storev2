/**
 * Published address of a legal document, or null. Only https counts: '#', an empty variable or a local address are not
 * something a person can read, so nothing may be accepted against them.
 */
export const publishedUrl = (value: string | null | undefined): string | null => {
  let url: URL
  try { url = new URL((value ?? '').trim()) } catch { return null }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.hostname.endsWith('.invalid')
  return url.protocol === 'https:' && !local && !url.username && !url.password ? url.toString() : null
}

/** Next replaces each `process.env.NEXT_PUBLIC_*` at build time: they must be written in full. */
export const legalLinks = (): { terms: string, privacy: string } | null => {
  const terms = publishedUrl(process.env.NEXT_PUBLIC_TERMS_URL)
  const privacy = publishedUrl(process.env.NEXT_PUBLIC_PRIVACY_URL)
  return terms && privacy ? { terms, privacy } : null
}
