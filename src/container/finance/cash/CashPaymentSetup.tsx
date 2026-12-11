'use client';

import type { FinancialKind, FinancialMethod } from 'npm-pkg-hook';
import {
 AlertInfo, Button, CheckboxCube, NewSelect, StatusTag, Text 
} from 'pkg-components';
import React, {
 useId, useMemo, useState 
} from 'react';

import styles from './cash-management.layout.module.css';

export type PaymentSetupMethod = Pick<FinancialMethod, 'payId' | 'name' | 'financialKind' | 'state'>;
export const FINANCIAL_KINDS: Array<{ value: FinancialKind; label: string; help: string }> = [
    { value: 'CASH', label: 'Efectivo', help: 'Entra físicamente a la caja y puede requerir vuelto.' },
    { value: 'BANK_TRANSFER', label: 'Transferencia', help: 'Llega a una cuenta; no suma efectivo físico.' },
    { value: 'CARD', label: 'Tarjeta', help: 'Pago procesado por datáfono o pasarela.' },
    { value: 'DIGITAL_WALLET', label: 'Billetera digital', help: 'Pago recibido por una billetera electrónica.' },
    { value: 'OTHER', label: 'Otro', help: 'Otro medio con origen financiero identificado.' },
    { value: 'UNKNOWN', label: 'Sin clasificar', help: 'Debes clasificarlo antes de poder cobrar.' }
];
interface CashPaymentSetupProps {
    methods: PaymentSetupMethod[];
    selectedIds: string[];
    onSelectedChange: (ids: string[]) => void;
    onClassify: (payId: string, kind: FinancialKind) => void;
    disabled?: boolean;
    canClassify?: boolean;
    mode?: 'opening' | 'catalog';
    onManageMethods?: () => void;
}
export function CashPaymentSetup({ methods, selectedIds, onSelectedChange, onClassify, disabled = false, canClassify = true, mode = 'opening', onManageMethods }: CashPaymentSetupProps) {
    const uid = useId();
    const [showExample, setShowExample] = useState(false);
    const eligible = useMemo(() => methods.filter(m => m.state === 'active' && m.financialKind !== 'UNKNOWN'), [methods]);
    const selection = useMemo(() => new Set(selectedIds), [selectedIds]);
    const unclassified = methods.filter(m => m.financialKind === 'UNKNOWN');
    const invalidSelected = selectedIds.some(id => !eligible.some(m => m.payId === id));
    const isOpening = mode === 'opening';
    const toggle = (payId: string) => {
        if (disabled) {return;}
        onSelectedChange(selection.has(payId) ? selectedIds.filter(id => id !== payId) : [...selectedIds, payId]);
    };
    return (
        <section className={isOpening ? styles.paymentPanel : styles.card} aria-label={isOpening ? 'Medios que recibirá esta caja' : 'Clasificación de medios de pago'}>
            <header className={styles.openingHeading}>
                <div className={styles.stepIntro}>
                    <Text as='h3' font='semibold'>{isOpening ? 'Selecciona los medios de cobro' : 'Clasifica los medios disponibles'}</Text>
                    <Text as='p' color='gray'>{isOpening ? 'Marca los medios que aceptarás durante esta sesión. Los demás no aparecerán al cobrar.' : 'La clasificación explica cómo se recibió el dinero; no cambia el nombre del medio.'}</Text>
                </div>
                {isOpening && <span className={styles.stepBadge} aria-live='polite'>{eligible.filter(m => selection.has(m.payId)).length} de {eligible.length}</span>}
            </header>
            {methods.length === 0 && <AlertInfo type='info' message='No hay medios registrados. Comprueba el catálogo financiero antes de continuar.' />}
            {unclassified.length > 0 && (
                <div className={styles.paymentNotice}>
                    <AlertInfo type='warning' title={`${unclassified.length} medio${unclassified.length === 1 ? '' : 's'} sin clasificar`} message='Para habilitarlos, define primero su tipo en Finanzas → Medios de pago.' role='status' />
                    {isOpening && onManageMethods && canClassify && <Button title='Ir a clasificar' type='button' primary={false} className={styles.secondary} onClick={onManageMethods} disabled={disabled}>Ir a clasificar</Button>}
                </div>
            )}
            <div className={styles.paymentItems}>
                {methods.map(method => {
                    const valid = method.state === 'active' && method.financialKind !== 'UNKNOWN';
                    const chosen = isOpening && selection.has(method.payId);
                    const kind = FINANCIAL_KINDS.find(x => x.value === method.financialKind);
                    return (
                        <div className={styles.paymentItem} key={method.payId} data-selected={chosen} data-eligible={valid}>
                            <div className={styles.paymentInfo}>
                                {isOpening ? (
                                    <CheckboxCube id={`${uid}-payment-${method.payId}`} size='sm' label={method.name} checked={chosen} disabled={disabled || (!valid && !chosen)} onChange={() => toggle(method.payId)} />
                                ) : <Text as='strong' font='semibold'>{method.name}</Text>}
                                <Text as='small' color='gray'>{kind?.help ?? 'Clasificación desconocida'}</Text>
                            </div>
                            {isOpening ? (
                                <StatusTag size='sm' tone={valid ? 'progress' : 'expired'} label={method.state !== 'active' ? 'Inactivo' : kind?.label ?? 'No disponible'} />
                            ) : (
                                <div className={styles.paymentSelect}>
                                    <NewSelect title='Tipo financiero' ariaLabel={`Tipo financiero de ${method.name}`} name={`kind-${method.payId}`} value={method.financialKind} options={FINANCIAL_KINDS} getOptionValue={option => option.value} getOptionLabel={option => option.label} autoSelectDefault={false} clearable={false} disabled={disabled || !canClassify} onValueChange={value => {
                                        const option = FINANCIAL_KINDS.find(item => item.value === value);
                                        if (option) {onClassify(method.payId, option.value);}
                                    }} />
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
            {isOpening && (
                <footer className={styles.paymentFooter}>
                    {invalidSelected && <AlertInfo type='error' message='Hay medios seleccionados que dejaron de estar disponibles. Desmárcalos.' />}
                    <Button title='Seleccionar todos los disponibles' type='button' primary={false} className={styles.secondary} disabled={disabled || eligible.length === 0} onClick={() => onSelectedChange(eligible.map(m => m.payId))}>Seleccionar todos los disponibles</Button>
                    <Text as='small' color='gray'>Para cambiar los medios aceptados, será necesario abrir un nuevo turno.</Text>
                </footer>
            )}
            {!isOpening && (
                <footer className={styles.paymentFooter}>
                    <Button title={showExample ? 'Ocultar ejemplos' : 'Ver ejemplos'} type='button' primary={false} className={styles.secondary} {...{ 'aria-expanded': showExample }} onClick={() => setShowExample(x => !x)}>{showExample ? 'Ocultar' : 'Ver'} ejemplos</Button>
                    {showExample && <Text as='p' color='gray'>Efectivo → Efectivo · Visa → Tarjeta · Transferencia bancaria → Transferencia.</Text>}
                </footer>
            )}
        </section>
    );
}
