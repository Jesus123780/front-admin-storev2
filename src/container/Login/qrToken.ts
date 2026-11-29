const ACCESS_PATH = /\/access\/([A-Za-z0-9_-]{43})(?:[/?#]|$)/

/**
 * Extracts the access token from a scanned/pasted value. Only the token is
 * kept: navigation always goes to this app's own /access route, so a QR can
 * never redirect elsewhere.
 */
export const accessTokenFrom = (value: string | null | undefined): string | null => {
  const text = String(value ?? '').trim()
  if (!text || text.length > 2048) {return null}
  if (/^[A-Za-z0-9_-]{43}$/.test(text)) {return text}
  const match = ACCESS_PATH.exec(text)
  return match ? match[1] : null
}
