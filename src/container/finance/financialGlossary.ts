/**
 * Single glossary of the payment summary: what each amount is called, whether it is inside the total and
 * who it belongs to. Presentation only; amounts always come settled from the server.
 * Vocabulary (see POS-Knowledge-Base/07-Financial-Engine/Glosario-financiero-UI.md):
 *  - "Total cobrado al cliente": what the customer pays the merchant (includes taxes, tip, collected delivery).
 *    It is NOT the merchant's own income.
 *  - Taxes belong to the State, the tip to the staff, collected delivery for a provider to that third party.
 */
export type AmountOwner = 'merchant' | 'state' | 'staff' | 'third' | 'info'

export interface GlossaryEntry { label: string; hint: string; owner: AmountOwner }

const entries: Record<string, GlossaryEntry> = {
  productGross: { label: 'Productos', owner: 'merchant', hint: 'Precio de los productos antes de descuentos. Es ingreso del comercio; si los precios incluyen impuestos, ese impuesto va dentro y pertenece al Estado.' },
  totalExtras: { label: 'Complementos', owner: 'merchant', hint: 'Adicionales y opciones elegidas con los productos. Ya están incluidos en el subtotal.' },
  gross: { label: 'Subtotal cobrable', owner: 'merchant', hint: 'Productos y complementos antes de descuentos. Es lo que se podría cobrar por la mercancía.' },
  discountAmount: { label: 'Descuento comercial', owner: 'merchant', hint: 'Rebaja que otorga el comercio. Reduce el total y también su ingreso.' },
  courtesyAmount: { label: 'Cortesías (no se cobran)', owner: 'info', hint: 'Productos regalados. Ya están excluidos del total; se muestran solo para información.' },
  netTotal: { label: 'Productos después de descuentos', owner: 'merchant', hint: 'Valor cobrado por la mercancía, con los impuestos incluidos en el precio. No incluye domicilio ni propina.' },
  taxIncluded: { label: 'Impuestos incluidos en los precios', owner: 'state', hint: 'Ya están dentro del precio de los productos; no se suman al total. Pertenecen al Estado (IVA o INC por pagar), no son ingreso del comercio.' },
  taxAdded: { label: 'Impuestos sumados al precio', owner: 'state', hint: 'Se suman al precio y sí están dentro del total. El comercio los recauda para el Estado; no son ingreso propio.' },
  delivery: { label: 'Domicilio cobrado (ingreso del comercio)', owner: 'merchant', hint: 'Domicilio propio cobrado por el comercio. Está incluido en el total.' },
  deliveryThird: { label: 'Domicilio cobrado para el proveedor', owner: 'third', hint: 'Está incluido en el total, pero el dinero pertenece al proveedor del domicilio: el comercio solo lo recauda y se lo debe. No es ingreso propio ni lleva impuesto del comercio.' },
  tip: { label: 'Propina', owner: 'staff', hint: 'Está incluida en el total, pero pertenece a los trabajadores (Ley 1935 de 2018). No es ingreso del comercio.' },
  merchantDeliveryCost: { label: 'Costo del domicilio a cargo del comercio', owner: 'merchant', hint: 'Lo que el comercio paga al mensajero. Solo informativo: el cliente no lo ve y no cambia el total.' },
  externalDelivery: { label: 'Domicilio externo', owner: 'third', hint: 'El cliente lo paga directamente al proveedor. No pasa por la caja, no está en el total cobrado y no es ingreso del comercio.' },
  customerTotal: { label: 'Costo total para el cliente', owner: 'info', hint: 'Todo lo que el cliente paga por su compra: lo que cobra el comercio más el domicilio que paga al proveedor.' },
  saleTotal: { label: 'Total cobrado al cliente', owner: 'info', hint: 'Lo que el cliente paga al comercio: productos, impuestos, propina y domicilios cobrados en caja. No es el ingreso propio del comercio.' },
  // Devoluciones y cancelaciones: el mismo vocabulario que el resumen de pago de la orden.
  merchandiseSold: { label: 'Mercancía de la venta', owner: 'merchant', hint: 'Productos y complementos después de descuentos, con sus impuestos. No incluye propina ni domicilio: esos no se devuelven con la mercancía.' },
  selection: { label: 'Selección cotizada', owner: 'merchant', hint: 'Valor de los productos que eliges devolver, calculado por el servidor con su impuesto y descuento originales.' },
  cashRounding: { label: 'Ajuste de redondeo de efectivo', owner: 'info', hint: 'Diferencia por entregar billetes y monedas exactos. No cambia lo que se devuelve en la venta.' },
  cashToHand: { label: 'Efectivo a entregar', owner: 'info', hint: 'Efectivo que sale de la caja y recibe el cliente.' },
  refunded: { label: 'Ya devuelto', owner: 'info', hint: 'Devoluciones confirmadas: dinero que ya salió del comercio hacia el cliente.' },
  refundPending: { label: 'Pendiente de confirmación', owner: 'info', hint: 'Devoluciones solicitadas que aún no se confirman, por ejemplo a la espera del abono de la tarjeta.' },
  refundable: { label: 'Aún reembolsable', owner: 'info', hint: 'Lo máximo que todavía se puede devolver por esta venta.' },
  refundBase: { label: 'Base original reembolsable', owner: 'info', hint: 'Lo que se podía devolver al inicio. Solo como referencia: lo que queda es «Aún reembolsable».' },
  tipKept: { label: 'Propina · no se devuelve', owner: 'staff', hint: 'Pertenece a los trabajadores (Ley 1935 de 2018), no al comercio. La cancelación la conserva y solo devuelve la mercancía.' },
  deliveryKept: { label: 'Domicilio · no se devuelve', owner: 'third', hint: 'Domicilio que cobró el comercio (propio o para un proveedor). La cancelación lo conserva; si el domicilio no se prestó, se resuelve por revisión manual.' },
  deliveryThirdKept: { label: 'Domicilio del proveedor · no se devuelve', owner: 'third', hint: 'Domicilio que el comercio cobró para el proveedor: no es ingreso propio y se le debe a él. La cancelación lo conserva; si no se prestó, se resuelve por revisión manual.' },
  deliveryOwnKept: { label: 'Domicilio propio · no se devuelve', owner: 'merchant', hint: 'Domicilio que presta y cobra el comercio. La cancelación lo conserva; si no se prestó, se resuelve por revisión manual.' },
  deliveryExternalPaid: { label: 'Domicilio externo · pagado al proveedor', owner: 'third', hint: 'El cliente lo pagó directamente al proveedor: nunca pasó por la caja del comercio, por eso no está en el total cobrado ni lo devuelve esta cancelación.' },
  chargedTotal: { label: 'Total cobrado al cliente', owner: 'info', hint: 'Lo que el cliente pagó al comercio: mercancía, propina y domicilio cobrados en caja. No es el ingreso propio del comercio.' },
  received: { label: 'Recibido', owner: 'info', hint: 'Dinero que realmente entró por el cobro. Puede diferir del total por el redondeo de efectivo.' },
  cashReceived: { label: 'Efectivo recibido', owner: 'info', hint: 'Efectivo que realmente entró por el cobro. Puede diferir del total por el redondeo.' },
  cancellationRounding: { label: 'Redondeo de efectivo', owner: 'info', hint: 'Diferencia entre lo cobrado y el efectivo recibido por redondeo. No cambia el total de la venta.' },
  refundsConfirmed: { label: 'Devoluciones confirmadas', owner: 'info', hint: 'Reembolsos ya confirmados de esta venta.' },
  refundsPending: { label: 'Devoluciones pendientes', owner: 'info', hint: 'Reembolsos solicitados que aún no se confirman.' },
  merchandiseNetAfter: { label: 'Mercancía neta', owner: 'merchant', hint: 'Mercancía que queda como venta después de las devoluciones confirmadas.' },
  taxBaseReturned: { label: 'Base gravable', owner: 'merchant', hint: 'Valor de la mercancía sin impuesto: el ingreso del comercio que se revierte con la devolución.' },
  taxReturned: { label: 'Impuesto', owner: 'state', hint: 'Impuesto que el comercio recaudó para el Estado. Al devolverlo se revierte con su tarifa original; no es ingreso del comercio.' },
  collect: { label: 'Importe que debe recaudar el cajero', owner: 'info', hint: 'Dinero que debe entrar a caja por esta venta. No incluye el domicilio externo.' }
}

export const glossary = (key: string): GlossaryEntry | undefined => entries[key]
export const glossaryEntry = (key: keyof typeof entries | string): GlossaryEntry => entries[key] ?? { label: key, hint: '', owner: 'info' }
