'use client';

import type { FinancialKind, FinancialMethod } from 'npm-pkg-hook';
import {
 AlertInfo, Button, CheckboxCube, StatusTag, Text 
} from 'pkg-components';
import React, { useId, useMemo } from 'react';

import { KIND } from './cash-format';
import styles from './cash-management.layout.module.css';

export type PaymentSetupMethod = Pick<FinancialMethod, 'payId' | 'name' | 'description' | 'financialKind' | 'state'>;
export const FINANCIAL_KINDS: Array<{ value: FinancialKind; label: string }> = [
    { value: 'CASH', label: 'Efectivo' },
    { value: 'BANK_TRANSFER', label: 'Transferencia' },
    { value: 'CARD', label: 'Tarjeta' },
    { value: 'DIGITAL_WALLET', label: 'Billetera digital' },
    { value: 'OTHER', label: 'Otro' },
    { value: 'UNKNOWN', label: 'Sin clasificar' }
];
interface CashPaymentSetupProps {
    methods: PaymentSetupMethod[];
    selectedIds: string[];
    onSelectedChange: (ids: string[]) => void;
    disabled?: boolean;
    canClassify?: boolean;
    onManageMethods?: () => void;
}
export function CashPaymentSetup({ methods, selectedIds, onSelectedChange, disabled = false, canClassify = true, onManageMethods }: CashPaymentSetupProps) {
    const uid = useId();
    const eligible = useMemo(() => methods.filter(m => m.state === 'active' && m.financialKind !== 'UNKNOWN'), [methods]);
    const selection = useMemo(() => new Set(selectedIds), [selectedIds]);
    const unclassified = methods.filter(m => m.financialKind === 'UNKNOWN');
    const invalidSelected = selectedIds.some(id => !eligible.some(m => m.payId === id));
    const toggle = (payId: string) => {
        if (disabled) {return;}
        onSelectedChange(selection.has(payId) ? selectedIds.filter(id => id !== payId) : [...selectedIds, payId]);
    };
    return (
        <section className={styles.paymentPanel} aria-label='Medios que recibirá esta caja'>
            <header className={styles.openingHeading}>
                <div className={styles.stepIntro}>
                    <Text as='h3' font='semibold'>Selecciona los medios de cobro</Text>
                    <Text as='p' className={styles.mutedText}>Marca los medios que aceptarás durante esta sesión. Los demás no aparecerán al cobrar.</Text>
                </div>
                <span className={styles.stepBadge} aria-live='polite'>{eligible.filter(m => selection.has(m.payId)).length} de {eligible.length}</span>
            </header>
            {methods.length === 0 && <AlertInfo type='info' message='No hay medios registrados. Comprueba el catálogo financiero antes de continuar.' />}
            {unclassified.length > 0 && (
                <div className={styles.paymentNotice}>
                    <AlertInfo type='warning' title={`${unclassified.length} medio${unclassified.length === 1 ? '' : 's'} sin clasificar`} message='Para habilitarlos, define primero su tipo en Finanzas → Medios de pago.' role='status' />
                    {onManageMethods && canClassify && <Button title='Ir a clasificar' type='button' primary={false} className={styles.secondary} onClick={onManageMethods} disabled={disabled}>Ir a clasificar</Button>}
                </div>
            )}
            <div className={styles.paymentItems}>
                {methods.map(method => {
                    const valid = method.state === 'active' && method.financialKind !== 'UNKNOWN';
                    const chosen = selection.has(method.payId);
                    return (
                        <div className={styles.paymentItem} key={method.payId} data-selected={chosen} data-eligible={valid}>
                            <div className={styles.paymentInfo}>
                                <CheckboxCube id={`${uid}-payment-${method.payId}`} size='sm' label={method.name} checked={chosen} disabled={disabled || (!valid && !chosen)} onChange={() => toggle(method.payId)} />
                                <Text as='small' className={styles.mutedText}>{method.description ?? KIND[method.financialKind].hint}</Text>
                            </div>
                            <StatusTag size='sm' tone={valid ? 'progress' : 'expired'} label={method.state !== 'active' ? 'Inactivo' : KIND[method.financialKind].label} />
                        </div>
                    );
                })}
            </div>
            <footer className={styles.paymentFooter}>
                {invalidSelected && <AlertInfo type='error' message='Hay medios seleccionados que dejaron de estar disponibles. Desmárcalos.' />}
                <Button title='Seleccionar todos los disponibles' type='button' primary={false} className={styles.secondary} disabled={disabled || eligible.length === 0} onClick={() => onSelectedChange(eligible.map(m => m.payId))}>Seleccionar todos los disponibles</Button>
                <Text as='small' className={styles.mutedText}>Para cambiar los medios aceptados, será necesario abrir un nuevo turno.</Text>
            </footer>
        </section>
    );
}
