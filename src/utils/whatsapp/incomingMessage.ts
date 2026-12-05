/** Number as people read it: Colombian mobiles as "300 999 8877", others with "+". */
export const displayWhatsappPhone = (digits: string | null): string | null => {
  if (!digits) {return null}
  const colombian = /^57(3\d{2})(\d{3})(\d{4})$/.exec(digits)
  return colombian ? `${colombian[1]} ${colombian[2]} ${colombian[3]}` : `+${digits}`
}

/** Deep link that opens the sale's side panel on the orders board. */
export const saleDetailHref = (code: string): string => `/orders?sale=${encodeURIComponent(code)}`
