/**
 * Contenido de la guía del recorrido de compras. Cada texto describe lo que el sistema ya hace (reglas de
 * `purchase-posting-rules.ts`, repositorios de compras y módulo de valoración); no promete comportamientos nuevos.
 * Los permisos son operaciones del backend: lo que el usuario no puede abrir o ejecutar no se ofrece.
 */

export type PurchaseStageId = 'suppliers' | 'orders' | 'receipts' | 'invoices' | 'payables' | 'valuation' | 'recipes'

/** Operación del backend que habilita una pantalla (QUERY) o una acción (MUTATION). */
export interface PurchaseOperation { name: string, type: 'QUERY' | 'MUTATION' }

export interface PurchaseInsight {
  /** Respuesta corta, siempre visible. */
  summary: string
  /** Explicación completa, detrás de «Ver más». */
  detail: string
}

export interface PurchaseAction {
  id: string
  label: string
  description: string
  icon: string
  href: string
  /** Sin esta operación la acción no se muestra. */
  requires: PurchaseOperation
}

export interface PurchaseTip { id: string, title: string, detail: string }

export interface PurchaseStage {
  id: PurchaseStageId
  /** Nombre de la pantalla (igual que en el menú lateral). */
  label: string
  /** Nombre del documento en los recorridos («Orden», «Recepción»…). */
  step: string
  icon: string
  href: string
  /** Consulta que necesita la pantalla; sin ella su enlace se muestra sin navegación. */
  view: PurchaseOperation
  /** Para qué sirve, en una frase. */
  summary: string
  /** Pregunta del bloque «cuándo» en el lenguaje de la pantalla. */
  whenTitle: string
  when: PurchaseInsight
  inventory: PurchaseInsight
  money: PurchaseInsight
  /** Qué puede hacer ahora, en orden de relevancia. */
  actions: readonly PurchaseAction[]
  /** Situaciones frecuentes y recorridos alternativos. */
  tips: readonly PurchaseTip[]
}

export interface PurchaseRoute {
  id: 'order' | 'direct'
  title: string
  badge: string
  /** Cuándo conviene esta ruta. */
  when: string
  steps: readonly PurchaseStageId[]
  /** Etapas que la ruta se salta, con el texto que las reemplaza (mantiene las columnas alineadas). */
  skipped?: Partial<Record<PurchaseStageId, string>>
}

/**
 * Rutas que el sistema soporta hoy. No son pasos obligatorios: el comerciante elige según cómo compra.
 * La factura antes de la recepción no existe todavía, por eso no aparece.
 */
export const PURCHASE_ROUTES: readonly PurchaseRoute[] = [
  { id: 'order', title: 'Con orden de compra', badge: 'Más control', when: 'Pides primero y controlas lo que llega, también por partes.', steps: ['orders', 'receipts', 'invoices', 'payables'] },
  {
    id: 'direct',
    title: 'Compra directa',
    badge: 'Atajo',
    when: 'Llegó con su factura y no hubo pedido.',
    steps: ['orders', 'receipts', 'invoices', 'payables'],
    skipped: { orders: 'Sin orden', receipts: 'Entra con la factura' }
  }
]
/** Pantallas relacionadas: se usan antes de comprar o cuando hacen falta, no en cada compra. */
export const SUPPORT_STAGES: readonly PurchaseStageId[] = ['suppliers', 'valuation', 'recipes']

const q = (name: string): PurchaseOperation => ({ name, type: 'QUERY' })
const m = (name: string): PurchaseOperation => ({ name, type: 'MUTATION' })

const ACTION = {
  newSupplier: { id: 'new-supplier', label: 'Crear un proveedor', description: 'Con sus productos y presentaciones', icon: 'IconSupplier', href: '/suppliers', requires: m('createThirdParty') },
  newOrder: { id: 'new-order', label: 'Hacer un pedido', description: 'Crea una orden de compra', icon: 'IconPurchaseOrder', href: '/purchases/orders', requires: m('createPurchaseOrder') },
  // Se recibe desde el detalle de la orden aprobada.
  receive: { id: 'receive', label: 'Recibir mercancía', description: 'Abre la orden y anota lo que llegó', icon: 'IconGoodsReceipt', href: '/purchases/orders', requires: m('receiveGoods') },
  invoice: { id: 'invoice', label: 'Registrar una factura', description: 'De lo recibido o compra directa', icon: 'IconSupplierBill', href: '/purchases/invoices', requires: m('registerSupplierInvoice') },
  pay: { id: 'pay', label: 'Pagar a un proveedor', description: 'Facturas por vencer o anticipos', icon: 'IconSupplierPayment', href: '/purchases/payables', requires: m('paySupplier') },
  value: { id: 'value', label: 'Valorar productos sin costo', description: 'Necesario antes de comprarlos', icon: 'IconStockValuation', href: '/purchases/valuation', requires: m('openInventoryValuation') },
  recipe: { id: 'recipe', label: 'Armar una receta', description: 'Insumos que descuenta cada plato', icon: 'IconRecipe', href: '/purchases/recipes', requires: m('saveProductRecipe') }
} as const satisfies Record<string, PurchaseAction>

export const PURCHASE_STAGES: Readonly<Record<PurchaseStageId, PurchaseStage>> = {
  suppliers: {
    id: 'suppliers',
    label: 'Proveedores',
    step: 'Proveedor',
    icon: 'IconSupplier',
    href: '/suppliers',
    view: q('thirdParties'),
    summary: 'Aquí guardas a quién le compras y qué productos te vende cada uno.',
    whenTitle: '¿Cuándo creo un proveedor?',
    when: { summary: 'Antes de tu primera compra con ese proveedor.', detail: 'Crea el proveedor y agrega sus productos con su referencia y presentación (por ejemplo, «Caja de 12»). Así las órdenes y facturas se llenan más rápido.' },
    inventory: { summary: 'No cambia tus existencias.', detail: 'Solo guarda datos del proveedor y de sus productos.' },
    money: { summary: 'No mueve dinero.', detail: 'Su perfil tributario decide si el IVA de sus facturas se puede descontar. Complétalo antes de registrar facturas.' },
    actions: [ACTION.newSupplier, ACTION.newOrder, ACTION.invoice],
    tips: [
      { id: 'archived', title: 'No aparece en una compra', detail: 'Revisa que esté activo: los proveedores archivados solo se consultan.' }
    ]
  },
  orders: {
    id: 'orders',
    label: 'Órdenes de compra',
    step: 'Orden',
    icon: 'IconPurchaseOrder',
    href: '/purchases/orders',
    view: q('purchaseOrders'),
    summary: 'Revisa lo que pediste a tus proveedores y registra lo que llega.',
    whenTitle: '¿Cuándo hago una orden?',
    when: { summary: 'Cuando vas a pedir y quieres controlar qué llega.', detail: 'Si la mercancía ya llegó sin pedido, sáltate este paso y registra una compra directa en Facturas.' },
    inventory: { summary: 'Todavía no suma unidades.', detail: 'Guarda el pedido como borrador. Al aprobarlo podrás recibir mercancía. Tus existencias aumentan al registrar lo recibido.' },
    money: { summary: 'Aún no debes nada.', detail: 'La orden no genera deuda ni asientos contables. La cuenta por pagar se crea al registrar la factura.' },
    actions: [ACTION.newOrder, ACTION.receive, ACTION.newSupplier],
    tips: [
      { id: 'partial', title: 'Llegó solo una parte', detail: 'Recibe lo que llegó: la orden queda pendiente por lo que falta.' },
      { id: 'close', title: 'El proveedor no enviará el resto', detail: 'Si ya recibiste una parte, cierra la orden. Si no recibiste nada, puedes cancelarla. En ambos casos debes indicar el motivo.' }
    ]
  },
  receipts: {
    id: 'receipts',
    label: 'Recepciones',
    step: 'Recepción',
    icon: 'IconGoodsReceipt',
    href: '/purchases/receipts',
    view: q('goodsReceipts'),
    summary: 'Una recepción registra la mercancía que entró físicamente a tu negocio.',
    whenTitle: '¿Cuándo registro una recepción?',
    when: { summary: 'Cuando llega el pedido, aunque no tengas la factura.', detail: 'Se crea al recibir desde la orden, con las cantidades que de verdad llegaron. Lo recibido queda «por facturar» hasta que registres su factura.' },
    inventory: { summary: 'Suma las unidades en ese momento.', detail: 'Entran con el costo de la orden como costo provisional, hasta que llegue la factura.' },
    money: { summary: 'Queda un saldo provisional con el proveedor.', detail: 'Aún no hay cuenta por pagar: queda registrada la mercancía recibida sin factura. Al facturar, el costo se ajusta al valor real y nace la deuda.' },
    actions: [ACTION.invoice, ACTION.receive, ACTION.value],
    tips: [
      { id: 'return', title: 'Devolver mercancía sin facturar', detail: 'Usa la devolución al proveedor. Si esas unidades ya están facturadas, registra una nota crédito sobre la factura.' },
      { id: 'reverse', title: 'Recibiste por error', detail: 'Puedes reversar la recepción mientras no tenga factura, devoluciones ni movimientos posteriores de esos productos.' },
      { id: 'no-cost', title: 'Producto sin costo', detail: 'Si tenía unidades sin costo, escribe cuánto te costaron en el mismo aviso que aparece al recibir.' }
    ]
  },
  invoices: {
    id: 'invoices',
    label: 'Facturas de proveedor',
    step: 'Factura',
    icon: 'IconSupplierBill',
    href: '/purchases/invoices',
    view: q('supplierInvoices'),
    summary: 'Aquí registras la factura del proveedor: lo que te cobra por la mercancía.',
    whenTitle: '¿Cuándo registro una factura?',
    when: { summary: 'Cuando el proveedor te entrega la factura.', detail: 'Puedes facturar mercancía que ya recibiste o registrar una compra directa: llegó la mercancía con su factura, sin orden previa.' },
    inventory: { summary: 'Solo la compra directa suma unidades.', detail: 'Facturar lo ya recibido no vuelve a sumar unidades. La compra directa sí, porque la mercancía entra con la factura.' },
    money: { summary: 'Nace lo que le debes al proveedor.', detail: 'Se crea la cuenta por pagar. El costo del inventario se ajusta al valor facturado (lo ya vendido ajusta el costo de ventas) y el IVA que se puede descontar queda separado del costo.' },
    actions: [ACTION.invoice, ACTION.pay, ACTION.receive],
    tips: [
      { id: 'credit', title: 'Descuento o devolución de lo facturado', detail: 'Registra una nota crédito sobre la factura.' },
      { id: 'void', title: 'Factura registrada por error', detail: 'Anúlala mientras no haya movimientos posteriores de esos productos; si los hay, registra una nota crédito.' },
      { id: 'tax', title: 'El impuesto no coincide', detail: 'Si el impuesto escrito no coincide con la tarifa vigente, el registro se detiene para que lo revises.' }
    ]
  },
  payables: {
    id: 'payables',
    label: 'Cuentas por pagar',
    step: 'Pago',
    icon: 'IconSupplierPayment',
    href: '/purchases/payables',
    view: q('supplierPayables'),
    summary: 'Lo que le debes a cada proveedor, ordenado por fecha de vencimiento.',
    whenTitle: '¿Cuándo pago?',
    when: { summary: 'Para pagar facturas o dejar un anticipo.', detail: 'También puedes aplicar un anticipo a facturas pendientes del mismo proveedor.' },
    inventory: { summary: 'No cambia tus existencias.', detail: 'Pagar no mueve mercancía.' },
    money: { summary: 'Baja tu deuda con el proveedor.', detail: 'El dinero sale del banco o de la caja abierta. Lo que pagas de más queda como anticipo a tu favor con ese proveedor.' },
    actions: [ACTION.pay, ACTION.invoice],
    tips: [
      { id: 'advance', title: 'Pagaste antes de la factura', detail: 'Queda como anticipo: aplícalo después a una factura del mismo proveedor.' },
      { id: 'cash', title: 'Pagar en efectivo', detail: 'Necesitas una caja abierta.' }
    ]
  },
  valuation: {
    id: 'valuation',
    label: 'Valoración del inventario',
    step: 'Valoración',
    icon: 'IconStockValuation',
    href: '/purchases/valuation',
    view: q('inventoryValuations'),
    summary: 'Registra cuánto te costaron las unidades que ya tenías antes de usar compras (por ejemplo, el stock inicial).',
    whenTitle: '¿Cuándo valoro un producto?',
    when: { summary: 'Una vez por producto con unidades «Sin costo».', detail: 'Sin ese costo no puedes recibir ni comprar más de ese producto.' },
    inventory: { summary: 'No cambia tus existencias.', detail: 'Solo les pone valor a las unidades que ya tienes.' },
    money: { summary: 'Se registra como inventario inicial.', detail: 'El valor se contabiliza como inventario inicial contra patrimonio. Valida las cifras con tu contador.' },
    actions: [ACTION.value, ACTION.invoice, ACTION.receive],
    tips: [
      { id: 'provisional', title: '«Costo provisional»', detail: 'Se recibió mercancía y falta su factura.' },
      { id: 'average', title: 'Costo promedio', detail: 'Se recalcula solo con cada compra.' }
    ]
  },
  recipes: {
    id: 'recipes',
    label: 'Recetas',
    step: 'Receta',
    icon: 'IconRecipe',
    href: '/purchases/recipes',
    view: q('productRecipe'),
    summary: 'Una receta dice qué insumos lleva un plato y en qué cantidad.',
    whenTitle: '¿Cuándo uso una receta?',
    when: { summary: 'Para platos que preparas.', detail: 'Por ejemplo, una hamburguesa con pan, carne y queso, que no cuentas como unidades en el inventario.' },
    inventory: { summary: 'Cada venta descuenta los insumos.', detail: 'El plato debe tener el control de inventario desactivado y sus insumos, activado.' },
    money: { summary: 'El costo del plato sale de sus insumos.', detail: 'Pasa al costo de ventas. Las ventas anteriores conservan su costo.' },
    actions: [ACTION.recipe, ACTION.value],
    tips: [
      { id: 'incomplete', title: 'Costo incompleto', detail: 'Si un insumo no tiene costo, el costo de la receta queda incompleto hasta valorarlo.' }
    ]
  }
}
