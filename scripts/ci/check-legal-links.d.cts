type FetchPage = (url: URL, init: { signal: AbortSignal }) => Promise<{ ok: boolean, status: number, text: () => Promise<string> }>

export function checkLegalLinks (env: Record<string, string | undefined>, fetchPage?: FetchPage): Promise<string[]>
