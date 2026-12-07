import { gql } from '@apollo/client'

/** Catálogo fiscal con el estado de su tarifa (C6). Consulta local: no depende del paquete de hooks. */
export const TAX_RATE_ALERTS = gql`
  query taxCategoryAlerts {
    taxCategories {
      code
      label
      alert
      alertUntil
    }
  }
`

export interface TaxCategoryAlert {
  code: string
  label: string
  /** EXPIRED | EXPIRING | STALE | RENEWAL_DUE; null = tarifa al día. */
  alert?: string | null
  /** Fecha civil YYYY-MM-DD. */
  alertUntil?: string | null
}

const longDate = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

/**
 * Fecha civil `YYYY-MM-DD` en texto ("31 de diciembre de 2026").
 * @param date fecha civil del back.
 * @returns texto o null si no es una fecha.
 */
export const formatCivilDate = (date?: string | null): string | null => {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {return null}
  const parsed = new Date(`${date}T00:00:00Z`)
  return Number.isNaN(parsed.getTime()) ? null : longDate.format(parsed)
}

/**
 * Avisos de tarifas que requieren actualizar la aplicación (C6, R4.10).
 * @param categories catálogo con `alert` y `alertUntil`.
 * @returns un mensaje por categoría con aviso; vacío si todo está al día.
 */
export const taxRateAlertNotices = (categories: readonly TaxCategoryAlert[] | null | undefined): string[] =>
  (categories ?? []).flatMap(category => {
    const until = formatCivilDate(category.alertUntil)
    switch (category.alert) {
      case 'RENEWAL_DUE':
        return [`La tarifa de «${category.label}» está certificada hasta el ${until ?? 'fin del periodo'}. Cuando se publique la siguiente, actualiza la aplicación; mientras tanto se sigue cobrando la tarifa actual.`]
      case 'STALE':
        return [`La tarifa de «${category.label}» estaba certificada hasta el ${until ?? 'periodo anterior'} y no se ha actualizado: se sigue cobrando la tarifa anterior. Actualiza la aplicación.`]
      case 'EXPIRING':
        return [`La tarifa de «${category.label}» deja de regir el ${until ?? 'fin del periodo'}. Después no se podrán vender productos con esa categoría hasta actualizar la aplicación.`]
      case 'EXPIRED':
        return [`«${category.label}» no tiene tarifa vigente${until ? ` desde el ${until}` : ''}: no se pueden vender productos con esa categoría hasta actualizar la aplicación.`]
      default:
        return []
    }
  })
