/**
 * Transferir la propiedad no se ofrece en producción: ni el botón ni el diálogo.
 * Solo es visibilidad; el permiso lo decide el backend.
 * @returns Si la interfaz puede ofrecer la transferencia.
 */
export const canOfferOwnershipTransfer = (): boolean => process.env.NODE_ENV !== 'production'
