import type { CSSProperties } from 'react'

/**
 * Misma caja que InputHooks (margen superior y alto): los NewSelect quedan alineados con los campos de texto.
 * Los selects viven en el cuerpo con scroll del diálogo, que recorta lo que sobresale:
 * la lista se despliega en el flujo (mismo criterio que compras) y el cuerpo la desplaza.
 */
export const FIELD_SELECT_STYLE = { '--ns-height': '56px', '--new-select-list-position': 'relative', marginTop: '8px', borderRadius: '10px' } as CSSProperties
