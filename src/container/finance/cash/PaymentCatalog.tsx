import type { FinancialKind } from 'npm-pkg-hook'
import {
 AwesomeModal, ContextualEmptyState, Icon, NewSelect, StatusTag 
} from 'pkg-components'
import { useState } from 'react'

import { KIND } from './cash-format'
import styles from './cash-management.layout.module.css'
import { FINANCIAL_KINDS, type PaymentSetupMethod } from './CashPaymentSetup'

interface PaymentCatalogProps {
  methods: PaymentSetupMethod[]
  disabled: boolean
  onClassify: (payId: string, kind: FinancialKind) => Promise<boolean>
}

const GROUPS = [
  { id: 'cash', title: 'Efectivo', detail: 'Entra al cajón y se cuenta en cada arqueo.', has: (kind: FinancialKind) => kind === 'CASH' },
  { id: 'electronic', title: 'Medios electrónicos', detail: 'El dinero llega a un banco o billetera. No aumentan el efectivo del cajón.', has: (kind: FinancialKind) => kind !== 'CASH' && kind !== 'UNKNOWN' },
  { id: 'unknown', title: 'Sin clasificar', detail: 'No se pueden usar al cobrar hasta que indiques su tipo.', has: (kind: FinancialKind) => kind === 'UNKNOWN' }
]

const stateOf = (method: PaymentSetupMethod) =>
  method.state !== 'active' ? { label: 'Deshabilitado', tone: 'expired' as const }
    : method.financialKind === 'UNKNOWN' ? { label: 'Sin clasificar', tone: 'pending' as const }
    : { label: 'Disponible', tone: 'success' as const }

/** Catálogo de medios de pago: separa lo que entra al cajón de lo que no. */
export const PaymentCatalog = ({ methods, disabled, onClassify }: PaymentCatalogProps) => {
  const [change, setChange] = useState<{ method: PaymentSetupMethod, kind: FinancialKind } | null>(null)
  if (methods.length === 0) {
    return <div className={styles.card}><ContextualEmptyState appearance='plain' layout='stacked' icon='IconWallet' title='No hay medios de pago' description='El catálogo financiero todavía no tiene medios registrados.' /></div>
  }
  const pick = (method: PaymentSetupMethod, kind: FinancialKind) => {
    if (kind === method.financialKind) {return}
    // Sin tipo, el servidor rechaza cobrar con ese medio, incluso en turnos ya abiertos: siempre se confirma.
    // Entrar o salir de «Efectivo» cambia lo que se espera encontrar en el cajón: se confirma.
    if (kind === 'UNKNOWN' || kind === 'CASH' || method.financialKind === 'CASH') {setChange({ method, kind }); return}
    void onClassify(method.payId, kind)
  }
  return (
    <>
      {GROUPS.map(group => {
        const items = methods.filter(method => group.has(method.financialKind))
        if (!items.length) {return null}
        return (
          <section aria-label={group.title} className={styles.card} key={group.id}>
            <header className={styles.sectionHeader}><h2>{group.title}</h2><p>{group.detail}</p></header>
            <ul className={styles.catalog}>
              {items.map(method => {
                const state = stateOf(method)
                return (
                  <li className={styles.catalogItem} key={method.payId}>
                    <span aria-hidden='true' className={styles.registerIcon} data-off={method.state !== 'active' || undefined}><Icon color='currentColor' icon={KIND[method.financialKind].icon} size={18} /></span>
                    <span className={styles.registerText}><strong>{method.name}</strong><small>{method.description ?? KIND[method.financialKind].hint}</small></span>
                    <StatusTag label={state.label} size='sm' tone={state.tone} />
                    <div className={styles.catalogKind}>
                      <NewSelect
                        ariaLabel={`Tipo financiero de ${method.name}`} name={`kind-${method.payId}`} density='compact' value={method.financialKind} options={FINANCIAL_KINDS}
                        getOptionValue={option => option.value} getOptionLabel={option => option.label} autoSelectDefault={false} clearable={false} disabled={disabled}
                        onValueChange={value => { const option = FINANCIAL_KINDS.find(item => item.value === value); if (option) {pick(method, option.value)} }}
                      />
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
      {change && (
        <AwesomeModal
          show size={styles.confirm} customHeight='auto' borderRadius='14px' padding={20}
          title='Cambiar el tipo de pago' confirm='Cambiar tipo' cancel='Cancelar' disabled={disabled} preventClose={disabled} hideOnConfirm={false}
          onConfirm={() => { void onClassify(change.method.payId, change.kind).then(() => setChange(null)) }} onHide={() => setChange(null)}
        >
          <p><strong>{change.method.name}</strong> pasará de {KIND[change.method.financialKind].label} a {KIND[change.kind].label}. {change.kind === 'UNKNOWN'
            ? 'Desde ahora no se podrá cobrar con este medio, tampoco en los turnos abiertos, hasta que vuelvas a indicar su tipo.'
            : change.kind === 'CASH' ? 'Desde ahora sus cobros se sumarán al efectivo que debe haber en el cajón.'
            : 'Desde ahora sus cobros no se sumarán al efectivo del cajón.'}</p>
        </AwesomeModal>
      )}
    </>
  )
}
