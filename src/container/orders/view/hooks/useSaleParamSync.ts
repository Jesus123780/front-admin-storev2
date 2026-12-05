import { useEffect, useRef } from 'react'

/**
 * Opens the sale when `?sale=` changes while the board is already mounted
 * (in-app navigation, e.g. "Ver venta" from a WhatsApp notice). The first
 * value is handled by the deep-link effect; the sale already open is not
 * reloaded (the board itself writes `?sale=` when a sale is opened).
 * @param saleParam Current `sale` query value.
 * @param openCode Code of the last sale loaded in the panel.
 * @param panelOpen Whether the panel is showing it (a hidden sale can be reopened).
 * @param openSale Opens a sale in the side panel.
 */
export const useSaleParamSync = (
  saleParam: string | null,
  openCode: string,
  panelOpen: boolean,
  openSale: (code: string, syncQuery: boolean) => Promise<unknown>
): void => {
  const lastSaleParam = useRef(saleParam)
  useEffect(() => {
    if (saleParam === lastSaleParam.current) {return}
    lastSaleParam.current = saleParam
    if (saleParam && !(panelOpen && saleParam === openCode)) {void openSale(saleParam, false)}
  }, [saleParam, openCode, panelOpen, openSale])
}
