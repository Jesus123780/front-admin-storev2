/** Support contact: the same one published by pos-landing (src/site.ts). Change both together. */
export const SUPPORT_CONTACT = {
  whatsappLabel: '301 454 8087',
  whatsappNumber: '573014548087',
  email: 'juvinaojesusd@gmail.com'
} as const

export const supportWhatsappUrl = (text: string): string =>
  `https://wa.me/${SUPPORT_CONTACT.whatsappNumber}?text=${encodeURIComponent(text)}`
