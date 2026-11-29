import type { SettingsSectionSchema, SettingsValues } from 'pkg-components'

/** Business-wide settings, ConfigurationScope.STORE (owner only). */
export const STORE_SETTINGS_COMPONENT = 'StoreSettings'

export const STORE_SETTINGS_DEFAULTS: SettingsValues = {
  currency: 'COP',
  numberFormat: 'es-CO',
  dateFormat: 'DD/MM/YYYY',
  timezone: 'America/Bogota',
  taxRate: 0,
  pricesIncludeTax: true,
  priceRounding: 'none',
  allowSaleWithoutStock: false,
  requireClientOnSale: false,
  maxDiscountPercent: 20,
  suggestedTipPercent: 0,
  autoAcceptOrders: false,
  defaultPrepTimeMinutes: 20,
  orderCancelWindowMinutes: 5,
  newOrderSound: true,
  lowStockThreshold: 5,
  notifyLowStock: true,
  trackStockMovements: true,
  receiptPaperSize: '80',
  receiptShowLogo: true,
  receiptAutoPrint: false,
  receiptCopies: 1,
  receiptHeader: '',
  receiptFooter: '¡Gracias por tu compra!',
  cashRequireOpening: true,
  cashBlindClose: false,
  cashMaxDifference: 0
}

export const STORE_SETTINGS_SECTIONS: SettingsSectionSchema[] = [
  {
    id: 'regional',
    title: 'Regional',
    description: 'Moneda, formatos y zona horaria del comercio.',
    icon: 'IconStore',
    fields: [
      {
        key: 'currency',
        label: 'Moneda',
        type: 'select',
        options: [
          { label: 'Peso colombiano (COP)', value: 'COP' },
          { label: 'Dólar (USD)', value: 'USD' },
          { label: 'Peso mexicano (MXN)', value: 'MXN' },
          { label: 'Sol peruano (PEN)', value: 'PEN' },
          { label: 'Euro (EUR)', value: 'EUR' }
        ]
      },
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
      { key: 'taxRate', label: 'Impuesto por defecto', type: 'number', min: 0, max: 100, step: 0.5, suffix: '%' },
      { key: 'pricesIncludeTax', label: 'Los precios incluyen impuesto', type: 'toggle' },
      {
        key: 'priceRounding',
        label: 'Redondeo del total',
        type: 'segmented',
        options: [
          { label: 'Ninguno', value: 'none' },
          { label: 'A 50', value: '50' },
          { label: 'A 100', value: '100' },
          { label: 'A 1.000', value: '1000' }
        ]
      },
      { key: 'maxDiscountPercent', label: 'Descuento máximo permitido', description: 'Tope para los descuentos que aplica el equipo.', type: 'number', min: 0, max: 100, suffix: '%' },
      { key: 'suggestedTipPercent', label: 'Propina sugerida', type: 'number', min: 0, max: 30, suffix: '%' },
      { key: 'allowSaleWithoutStock', label: 'Permitir vender sin stock', type: 'toggle' },
      { key: 'requireClientOnSale', label: 'Exigir cliente en cada venta', type: 'toggle' }
    ]
  },
  {
    id: 'orders',
    title: 'Pedidos',
    description: 'Comportamiento de los pedidos entrantes.',
    icon: 'IconNotification',
    fields: [
      { key: 'autoAcceptOrders', label: 'Aceptar pedidos automáticamente', type: 'toggle' },
      { key: 'defaultPrepTimeMinutes', label: 'Tiempo de preparación estimado', type: 'number', min: 1, max: 240, suffix: 'min' },
      { key: 'orderCancelWindowMinutes', label: 'Ventana para cancelar', description: 'Minutos en que el cliente puede cancelar tras pedir.', type: 'number', min: 0, max: 60, suffix: 'min' },
      { key: 'newOrderSound', label: 'Sonido al recibir pedido', type: 'toggle' }
    ]
  },
  {
    id: 'inventory',
    title: 'Inventario',
    icon: 'IconBox',
    fields: [
      { key: 'trackStockMovements', label: 'Registrar movimientos de stock', type: 'toggle' },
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
      {
        key: 'receiptPaperSize',
        label: 'Tamaño de papel',
        type: 'segmented',
        options: [
          { label: '58 mm', value: '58' },
          { label: '80 mm', value: '80' },
          { label: 'Carta', value: 'letter' }
        ]
      },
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
    icon: 'IconWallet',
    fields: [
      { key: 'cashRequireOpening', label: 'Exigir apertura de caja para vender', type: 'toggle' },
      { key: 'cashBlindClose', label: 'Cierre ciego', description: 'El cajero cuenta sin ver el total esperado.', type: 'toggle' },
      { key: 'cashMaxDifference', label: 'Diferencia tolerada al cerrar', type: 'number', min: 0, step: 100 }
    ]
  }
]
