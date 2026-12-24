'use client'
import type { DeliveryCheckout, DeliveryMode } from 'npm-pkg-hook'
import {
  AlertInfo,
  AmountInput,
  Button,
  formatExactMoney,
  Icon,
  InputHooks,
  NewSelect,
  Text,
  Tooltip
} from 'pkg-components'
import { type ReactNode, useId } from 'react'

import styles from './styles.module.css'

const labels: Record<DeliveryMode, string> = {
  NONE: 'Retiro o consumo en local. No se cobra domicilio.',
  MERCHANT: 'La tarifa entra en el cobro y es ingreso del comercio.',
  MERCHANT_EXTERNAL: 'El comercio cobra el servicio y asume el costo del proveedor.',
  THIRD_PARTY_COLLECTED: 'El comercio recauda y debe entregar la tarifa al proveedor.',
  THIRD_PARTY_DIRECT: 'El cliente paga el domicilio directamente al proveedor.',
  MERCHANT_SUBSIDIZED: 'El cliente no paga el domicilio; el comercio asume el costo.',
  MERCHANT_SUBSIDIZED_EXTERNAL: 'El comercio cubre el costo del proveedor externo.'
}
const costModes = new Set(['MERCHANT', 'MERCHANT_EXTERNAL', 'MERCHANT_SUBSIDIZED', 'MERCHANT_SUBSIDIZED_EXTERNAL'])

/** Texto exacto del backend con el formato numérico y la moneda de la tienda. */
const money = (value: string) => formatExactMoney(value)
/** Importe numérico del cobro en efectivo con el mismo formato exacto. */
const cash = (value: number) => formatExactMoney(Math.abs(value).toFixed(2))

/** Redondeo de efectivo aceptado: solo cambia lo que se recibe, no el valor de la venta. */
export interface DeliveryCashRounding { rounding: number; payable: number }

/**
 * AmountInput entrega un número; el borrador del hook guarda el texto decimal
 * ("5000.5"), que `formatDraftMoney` valida y normaliza sin perder exactitud.
 * @param value - Valor emitido por AmountInput.
 * @returns Texto decimal o vacío.
 */
export const amountText = (value: string | number | undefined): string =>
  value === undefined || value === '' ? '' : String(value)

/**
 * Fila del resumen: ícono, concepto, ayuda contextual (Tooltip en portal: el modal recorta su contenido) e importe.
 * @param root0 - Props.
 * @param root0.icon - Clave de Icon de pkg-components.
 * @param root0.label - Concepto.
 * @param root0.help - Explicación para el comercio.
 * @param root0.value - Importe ya formateado.
 * @param root0.total - Fila destacada.
 * @returns Fila de la lista de definición.
 */
function SummaryRow({ icon, label, help, value, total = false }: { icon: string; label: string; help: string; value: ReactNode; total?: boolean }) {
  return (
    <div className={total ? styles.total : styles.line}>
      <dt className={styles.term}>
        <span className={styles.termIcon} aria-hidden='true'><Icon icon={icon} size={total ? 18 : 16} style={{ cursor: 'inherit' }} /></span>
        <span>{label}</span>
        <Tooltip portal position='top' text={help}>
          <span className={styles.help} tabIndex={0} role='img' aria-label={`Qué es ${label}`}>
            <Icon icon='IconInfo' size={13} style={{ cursor: 'help' }} />
          </span>
        </Tooltip>
      </dt>
      <dd>{value}</dd>
    </div>
  )
}

/**
 * Modalidad de domicilio del POS con los controles de pkg-components
 * (NewSelect, AmountInput, InputHooks, AlertInfo, Button, Text).
 * @param root0 - Props.
 * @param root0.checkout - Estado del hook useDeliveryCheckout.
 * @param root0.disabled - Bloquea la edición (cobro en curso).
 * @param root0.compact - Sin encabezado ni totales de mercancía.
 * @param root0.cashRounding - Redondeo de efectivo aceptado; muestra total de la venta, ajuste y lo que se cobra.
 * @returns Panel de entrega.
 */
export function DeliveryCheckoutPanel({ checkout: c, disabled = false, compact = false, cashRounding = null }: { checkout: DeliveryCheckout; disabled?: boolean; compact?: boolean; cashRounding?: DeliveryCashRounding | null }) {
  const uid = useId()
  const m = c.method
  const t = c.totals
  const lock = disabled || c.loading

  return (
    <section
      className={compact ? `${styles.panel} ${styles.flat}` : styles.panel}
      aria-label={compact ? 'Modalidad de entrega' : undefined}
      aria-labelledby={compact ? undefined : `${uid}-title`}
      aria-busy={c.loading || c.pending}
    >
      {!compact && (
        <header className={styles.header}>
          <Text as='h3' className={styles.title} size='md' weight='bold'><span id={`${uid}-title`}>Modalidad de domicilio</span></Text>
          <Text as='p' size='xs' className={styles.muted}>Define quién recibe el dinero del envío.</Text>
        </header>
      )}

      <div className={styles.fields}>
        <NewSelect
          id={`${uid}-method`}
          name='deliveryMethod'
          title='Método de entrega'
          placeholder='Selecciona una modalidad'
          optionName='name'
          options={c.methods as unknown as Array<Record<string, unknown>>}
          value={m?.id ?? ''}
          disabled={lock}
          loading={c.loading}
          getOptionValue={option => String((option as { id?: string })?.id ?? '')}
          onChange={(event: { target?: { value?: unknown } }) => c.select(String(event?.target?.value ?? ''))}
        />
        {m && <Text as='p' size='xs' className={styles.muted}>{labels[m.mode]}</Text>}

        {m && m.allowFeeOverride && (
          <AmountInput
            allowDecimals
            decimalsLimit={2}
            disabled={lock}
            id={`${uid}-fee`}
            label='Tarifa que paga el cliente'
            name='customerFee'
            placeholder='0'
            value={c.draft.customerFee}
            onValueChange={value => c.edit('customerFee', amountText(value))}
          />
        )}
        {m && !m.allowFeeOverride && m.mode !== 'NONE' && m.defaultFee !== null && (
          <div className={styles.line}><span>Tarifa configurada</span><strong>{money(m.defaultFee)}</strong></div>
        )}

        {m?.providerType === 'THIRD_PARTY' && (
          <>
            <InputHooks
              disabled={lock}
              marginBottom='none'
              name='providerName'
              title='Domiciliario o empresa externa'
              value={c.draft.providerName}
              onChange={event => c.edit('providerName', event.target.value.slice(0, 100))}
            />
            <InputHooks
              disabled={lock}
              marginBottom='none'
              name='providerRef'
              title='Referencia del proveedor (opcional)'
              value={c.draft.providerRef}
              onChange={event => c.edit('providerRef', event.target.value.slice(0, 100))}
            />
          </>
        )}

        {m && costModes.has(m.mode) && (
          <div className={styles.field}>
            <AmountInput
              allowDecimals
              decimalsLimit={2}
              disabled={lock}
              id={`${uid}-cost`}
              label='Costo asumido por el comercio (opcional)'
              name='providerCost'
              placeholder='Sin determinar'
              value={c.draft.providerCost}
              onValueChange={value => c.edit('providerCost', amountText(value))}
            />
            <Text as='p' size='xs' className={styles.muted}>Es un costo, no un descuento de mercancía.</Text>
          </div>
        )}
      </div>

      {(c.loading || c.pending) && (
        <p className={styles.status} role='status'>
          <span className={styles.spinner} aria-hidden='true' /> {c.loading ? 'Consultando modalidades…' : 'Cotizando domicilio…'}
        </p>
      )}
      {!c.loading && !c.pending && !c.ready && (
        <div className={styles.warning}>
          <AlertInfo type='warning' size='sm' role='status' message={c.blockingMessage} />
          <Button primary={false} disabled={disabled} onClick={c.retry}>Actualizar modalidades</Button>
        </div>
      )}

      {c.ready && t && (
        <dl className={styles.summary}>
          {!compact && <SummaryRow icon='IconBoxes' label='Neto de mercancía' help='Valor de los productos después de descuentos, sin domicilio.' value={money(t.merchandiseNet)} />}
          <SummaryRow icon='IconDelivery' label='Domicilio cobrado en POS' help='Tarifa de envío que el cliente paga en esta caja junto con la venta.' value={money(t.posCharge)} />
          {t.externalCharge !== '0.00' && <SummaryRow icon='IconDelivery' label='Pago directo al proveedor' help='El cliente le paga este valor directamente al domiciliario. No entra en tu caja.' value={money(t.externalCharge)} />}
          {t.thirdPartyPayable !== '0.00' && <SummaryRow icon='IconWallet' label='Por entregar a terceros' help='Lo recibes en caja, pero debes entregarlo al proveedor del domicilio. No es ingreso tuyo.' value={money(t.thirdPartyPayable)} />}
          {t.merchantCost !== null && t.merchantCost !== '0.00' && <SummaryRow icon='IconTag' label='Costo de domicilio' help='Lo que te cuesta el envío. Es un gasto del comercio; no reduce lo que paga el cliente.' value={money(t.merchantCost)} />}
          {t.merchantCost === null && <Text as='p' size='xs' className={styles.muted}>Costo del servicio aún no determinado.</Text>}
          {!compact && cashRounding === null && <SummaryRow total icon='IconCashRegister' label='A cobrar en POS' help='Lo que el cliente paga ahora en esta caja: mercancía más domicilio cobrado en POS.' value={money(t.checkoutTotal)} />}
          {!compact && cashRounding !== null && (
            <>
              <SummaryRow icon='IconInvoice' label='Total de la venta' help='Valor con el que queda registrada la venta, antes del redondeo de efectivo.' value={money(t.checkoutTotal)} />
              <SummaryRow icon='IconRounding' label='Redondeo de efectivo' help='Ajuste porque no hay moneda para cobrar el valor exacto. Solo cambia el efectivo que recibes, no el valor de la venta.' value={`${cashRounding.rounding < 0 ? '−' : '+'} ${cash(cashRounding.rounding)}`} />
              <SummaryRow total icon='IconCashRegister' label='A cobrar en efectivo' help='Lo que el cliente te entrega en efectivo después del redondeo.' value={cash(cashRounding.payable)} />
            </>
          )}
          <SummaryRow icon='IconChart' label='Ingresos propios estimados*' help='Lo que corresponde al comercio: mercancía más domicilio propio, sin lo que se entrega a terceros. Antes de costos e impuestos; no es utilidad.' value={money(t.merchantRevenue)} />
          {t.externalCharge !== '0.00' && <SummaryRow icon='IconWallet' label='Total que paga el cliente' help='Suma de lo que paga en caja y lo que paga directo al proveedor del domicilio.' value={money(t.customerTotal)} />}
          <Text as='p' size='xs' className={styles.muted}>*Antes de costos e impuestos; no es utilidad.</Text>
          {cashRounding !== null && <Text as='p' size='xs' className={styles.muted}>La venta se registra por {money(t.checkoutTotal)}; el redondeo solo ajusta el efectivo que recibes.</Text>}
        </dl>
      )}
    </section>
  )
}
