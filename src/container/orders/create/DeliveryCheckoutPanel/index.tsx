'use client'
import type { DeliveryCheckout, DeliveryMode } from 'npm-pkg-hook'
import {
  AlertInfo,
  AmountInput,
  Button,
  formatExactMoney,
  InputHooks,
  NewSelect,
  Text
} from 'pkg-components'
import { useId } from 'react'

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

/**
 * AmountInput entrega un número; el borrador del hook guarda el texto decimal
 * ("5000.5"), que `formatDraftMoney` valida y normaliza sin perder exactitud.
 * @param value - Valor emitido por AmountInput.
 * @returns Texto decimal o vacío.
 */
export const amountText = (value: string | number | undefined): string =>
  value === undefined || value === '' ? '' : String(value)

/**
 * Modalidad de domicilio del POS con los controles de pkg-components
 * (NewSelect, AmountInput, InputHooks, AlertInfo, Button, Text).
 * @param root0 - Props.
 * @param root0.checkout - Estado del hook useDeliveryCheckout.
 * @param root0.disabled - Bloquea la edición (cobro en curso).
 * @param root0.compact - Sin encabezado ni totales de mercancía.
 * @returns Panel de entrega.
 */
export function DeliveryCheckoutPanel({ checkout: c, disabled = false, compact = false }: { checkout: DeliveryCheckout; disabled?: boolean; compact?: boolean }) {
  const uid = useId()
  const m = c.method
  const t = c.totals
  const lock = disabled || c.loading

  return (
    <section
      className={styles.panel}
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
          {!compact && <div className={styles.line}><dt>Neto de mercancía</dt><dd>{money(t.merchandiseNet)}</dd></div>}
          <div className={styles.line}><dt>Domicilio cobrado en POS</dt><dd>{money(t.posCharge)}</dd></div>
          {t.externalCharge !== '0.00' && <div className={styles.line}><dt>Pago directo al proveedor</dt><dd>{money(t.externalCharge)}</dd></div>}
          {t.thirdPartyPayable !== '0.00' && <div className={styles.line}><dt>Por entregar a terceros</dt><dd>{money(t.thirdPartyPayable)}</dd></div>}
          {t.merchantCost !== null && t.merchantCost !== '0.00' && <div className={styles.line}><dt>Costo de domicilio</dt><dd>{money(t.merchantCost)}</dd></div>}
          {t.merchantCost === null && <Text as='p' size='xs' className={styles.muted}>Costo del servicio aún no determinado.</Text>}
          {!compact && <div className={styles.total}><dt>A cobrar en POS</dt><dd>{money(t.checkoutTotal)}</dd></div>}
          <div className={styles.line}><dt>Ingresos propios estimados*</dt><dd>{money(t.merchantRevenue)}</dd></div>
          {t.externalCharge !== '0.00' && <div className={styles.line}><dt>Total que paga el cliente</dt><dd>{money(t.customerTotal)}</dd></div>}
          <Text as='p' size='xs' className={styles.muted}>*Antes de costos e impuestos; no es utilidad.</Text>
        </dl>
      )}
    </section>
  )
}
