/** Notificación de la app (mismo contrato que Context.sendNotification). */
export type ClientNotify = (opts?: Partial<{ title: string, description: string, backgroundColor: string, link: { text: string, href: string } | null }>) => void
