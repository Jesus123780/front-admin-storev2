import type { SettingsSectionSchema, SettingsValues } from 'pkg-components'

import { buildTaxSection } from './taxSettings'

/**
 * Sentidos del redondeo de efectivo y a quién favorece cada uno. Mismo texto que el aviso de la caja
 * (CASH_ROUNDING_BENEFICIARY de pkg-components); literal aquí para que el esquema no cargue componentes.
 */
export const CASH_ROUNDING_OPTIONS = [
  { label: 'Hacia abajo · a favor del cliente', value: 'DOWN' },
  { label: 'Hacia arriba · a favor del comercio', value: 'UP' }
]

/** Business-wide settings, ConfigurationScope.STORE (owner only). */
export const STORE_SETTINGS_COMPONENT = 'StoreSettings'

export const STORE_SETTINGS_DEFAULTS: SettingsValues = {
  // Sin `currency`: el POS solo opera en pesos colombianos y el back rechaza otra moneda.
  numberFormat: 'es-CO',
  dateFormat: 'DD/MM/YYYY',
  timezone: 'America/Bogota',
  // taxRate (deprecado) ya no se edita: el impuesto sale de la categoría.
  pricesIncludeTax: true,
  taxEnabled: false,
  taxActivity: null,
  taxDefaultCode: null,
  deliveryTaxable: true,
  requireClientOnSale: false,
  whatsappSaleNotice: false,
  checkoutVoice: true,
  // D-12: mismo default que el back (DEFAULT_MAX_DISCOUNT_PERCENT).
  maxDiscountPercent: 10,
  suggestedTipPercent: 0,
  newOrderSound: true,
  lowStockThreshold: 5,
  notifyLowStock: true,
  receiptShowLogo: true,
  receiptAutoPrint: false,
  receiptCopies: 1,
  receiptHeader: '',
  receiptFooter: '¡Gracias por tu compra!',
  // Mismo default que el back (ausente = DOWN): el redondeo de efectivo favorece al cliente.
  cashRoundingDirection: 'DOWN'
}

export const STORE_SETTINGS_SECTIONS: SettingsSectionSchema[] = [
  {
    id: 'regional',
    title: 'Regional',
    description: 'Formatos y zona horaria del comercio. Los valores siempre están en pesos colombianos (COP).',
    icon: 'IconStore',
    fields: [
      {
        key: 'numberFormat',
        label: 'Formato numérico',
        description: 'Separadores de miles y decimales.',
        type: 'select',
        options: [
          { label: '1.234,56', value: 'es-CO' },
          { label: '1,234.56', value: 'en-US' }
        ]
      },
      {
        key: 'dateFormat',
        label: 'Formato de fecha',
        type: 'segmented',
        options: [
          { label: 'DD/MM/AAAA', value: 'DD/MM/YYYY' },
          { label: 'MM/DD/AAAA', value: 'MM/DD/YYYY' },
          { label: 'AAAA-MM-DD', value: 'YYYY-MM-DD' }
        ]
      },
      {
        key: 'timezone',
        label: 'Zona horaria',
        type: 'select',
        options: [
          { label: 'Bogotá (GMT-5)', value: 'America/Bogota' },
          { label: 'Ciudad de México (GMT-6)', value: 'America/Mexico_City' },
          { label: 'Lima (GMT-5)', value: 'America/Lima' },
          { label: 'Madrid (GMT+1)', value: 'Europe/Madrid' }
        ]
      }
    ]
  },
  {
    id: 'sales',
    title: 'Ventas',
    description: 'Reglas aplicadas al registrar una venta.',
    icon: 'IconSales',
    fields: [
      { key: 'maxDiscountPercent', label: 'Descuento máximo permitido', description: 'Tope para los descuentos de quien no tiene permiso para aprobar descuentos (Ventas · Aprobar); las cortesías también exigen ese permiso.', type: 'number', min: 0, max: 100, suffix: '%' },
      { key: 'suggestedTipPercent', label: 'Propina sugerida', type: 'number', min: 0, max: 30, suffix: '%' },
      { key: 'requireClientOnSale', label: 'Exigir cliente en cada venta', type: 'toggle' },
      {
        key: 'whatsappSaleNotice',
        label: 'Avisar cada venta por WhatsApp',
        description: 'Envía el número y el total de cada venta al WhatsApp del comercio. Solo se envía si está vinculado y conectado.',
        descriptionLink: { href: '/whatsapp', label: 'Vincular WhatsApp' },
        type: 'toggle'
      },
      {
        key: 'checkoutVoice',
        label: 'Anunciar cobros por voz',
        description: 'La caja dice el total, el pago recibido, el cambio y si un pago quedó pendiente o fue rechazado. Cada persona puede silenciarlo en su perfil.',
        type: 'toggle'
      }
    ]
  },
  // Versión estática (sin catálogo): la página la reemplaza con buildTaxSection(...).
  buildTaxSection(),
  {
    id: 'orders',
    title: 'Pedidos',
    description: 'Comportamiento de los pedidos entrantes.',
    icon: 'IconNotification',
    fields: [
      { key: 'newOrderSound', label: 'Sonido al recibir pedido', type: 'toggle' }
    ]
  },
  {
    id: 'inventory',
    title: 'Inventario',
    icon: 'IconBox',
    fields: [
      { key: 'notifyLowStock', label: 'Avisar stock bajo', type: 'toggle' },
      {
        key: 'lowStockThreshold',
        label: 'Umbral de stock bajo',
        type: 'number',
        min: 0,
        max: 10000,
        suffix: 'und',
        disabledWhen: (values) => !values.notifyLowStock
      }
    ]
  },
  {
    id: 'receipt',
    title: 'Recibos e impresión',
    icon: 'IconPrint',
    fields: [
      { key: 'receiptShowLogo', label: 'Mostrar logo', type: 'toggle' },
      { key: 'receiptAutoPrint', label: 'Imprimir al cerrar la venta', type: 'toggle' },
      { key: 'receiptCopies', label: 'Copias', type: 'number', min: 1, max: 5 },
      { key: 'receiptHeader', label: 'Encabezado', description: 'NIT, dirección o texto legal.', type: 'textarea', maxLength: 200 },
      { key: 'receiptFooter', label: 'Pie de ticket', type: 'textarea', maxLength: 200 }
    ]
  },
  {
    id: 'cash',
    title: 'Caja',
    description: 'La base de apertura, el arqueo ciego y la tolerancia del cierre se definen en cada caja.',
    descriptionLink: { href: '/finance/cash', label: 'Ir a las cajas' },
    icon: 'IconWallet',
    fields: [
      {
        key: 'cashRoundingDirection',
        label: 'Redondeo de efectivo',
        description: 'Cuando el total no se puede pagar exacto con la moneda mínima, la caja propone este redondeo. Hacia abajo, el comercio asume la diferencia; hacia arriba, la paga el cliente. El cajero lo confirma en cada venta y puede cambiarlo; la venta se registra siempre por su total.',
        type: 'segmented',
        options: CASH_ROUNDING_OPTIONS
      }
    ]
  }
]
