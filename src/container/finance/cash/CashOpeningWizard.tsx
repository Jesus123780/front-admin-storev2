'use client';

import type {
 CashRegister, FinancialKind, FinancialMethod 
} from 'npm-pkg-hook';
import {
 AlertInfo, Button, CashDenominationCounter, countCashMinor, formatCashMinor, InputHooks, NewSelect, Stepper, Text 
} from 'pkg-components';
import React, {
 useId, useMemo, useState 
} from 'react';

import styles from './cash-management.layout.module.css';
import {
 type OpeningSource, type OpeningStep,validateCashOpening 
} from './cash-opening-validation';
import { CashPaymentSetup } from './CashPaymentSetup';

type Counts = React.ComponentProps<typeof CashDenominationCounter>['value'];
interface CashOpeningWizardProps {
    register: CashRegister;
    counts: Counts;
    onCountsChange: (counts: Counts) => void;
    methods: FinancialMethod[];
    selectedPaymentIds: string[];
    onSelectedPaymentChange: (ids: string[]) => void;
    canClassify: boolean;
    onClassify: (payId: string, kind: FinancialKind) => void;
    onManageMethods: () => void;
    methodsReady: boolean;
    source: OpeningSource;
    onSourceChange: (value: OpeningSource) => void;
    previousSessionId: string | null;
    previousRetainedMinor: string | null;
    previousReady: boolean;
    forcePrevious?: boolean;
    reference: string;
    onReferenceChange: (value: string) => void;
    notes: string;
    onNotesChange: (value: string) => void;
    disabled?: boolean;
    submitting?: boolean;
    serverError?: string;
    onValidationError: (message: string) => void;
    onSubmit: () => Promise<unknown> | void;
}
const STEPS = ['Contar efectivo', 'Medios de pago', 'Origen y confirmar'];
export function CashOpeningWizard({ register, counts, onCountsChange, methods, selectedPaymentIds, onSelectedPaymentChange, canClassify, onClassify, onManageMethods, methodsReady, source, onSourceChange, previousSessionId, previousRetainedMinor, previousReady, forcePrevious = false, reference, onReferenceChange, notes, onNotesChange, disabled = false, submitting = false, serverError, onValidationError, onSubmit }: CashOpeningWizardProps) {
    const titleId = useId();
    const [step, setStep] = useState<OpeningStep>(0);
    const [attempted, setAttempted] = useState(false);
    const countedMinor = String(countCashMinor(counts));
    const availableNames = useMemo(() => {
        const ids = new Set(selectedPaymentIds);
        return methods.filter(m => ids.has(m.payId)).map(m => m.name);
    }, [methods, selectedPaymentIds]);
    const draft = {
        registerId: register.id,
        minimumFloatMinor: register.minimumFloatMinor,
        countedMinor,
        methods,
        selectedPaymentMethodIds: selectedPaymentIds,
        source,
        previousSessionId,
        previousRetainedMinor,
        reference,
        notes,
        catalogReady: methodsReady,
        previousReady
    };
    const validation = validateCashOpening(draft);
    const visibleIssue = attempted && validation?.step === step ? validation : null;
    const moveTo = (requested: number) => {
        if (disabled || submitting || requested < 0 || requested > 2) {return;}
        if (requested <= step) {
            setStep(requested as OpeningStep);
            setAttempted(false);
            return;
        }
        const error = validateCashOpening(draft);
        if (error && error.step < requested) {
            setStep(error.step);
            setAttempted(true);
            onValidationError(error.message);
            return;
        }
        setStep(requested as OpeningStep);
        setAttempted(false);
    };
    const submit = () => {
        if (disabled || submitting) {return;}
        const error = validateCashOpening(draft);
        if (error) {
            setStep(error.step);
            setAttempted(true);
            onValidationError(error.message);
            return;
        }
        void onSubmit();
    };
    const originOptions: Array<{ id: OpeningSource; name: string; disabled?: boolean }> = [
        { id: 'TREASURY', name: 'Tesorería / caja fuerte' },
        { id: 'PREVIOUS_SESSION', name: 'Base del turno anterior', disabled: !previousSessionId },
        { id: 'OTHER_DOCUMENTED', name: 'Otro origen documentado' }
    ];
    const notesRequired = source === 'PREVIOUS_SESSION' && previousRetainedMinor !== countedMinor;
    return (
        <section className={styles.card} aria-labelledby={titleId} aria-busy={submitting}>
            <header className={styles.openingHeading}>
                <div className={styles.headingCopy}>
                    <Text as='span' className={styles.eyebrow}>APERTURA GUIADA</Text>
                    <Text as='h2' id={titleId} className={styles.wizardTitle} font='semibold'>Abrir {register.name}</Text>
                    <Text as='p' color='gray'>Tres pasos para registrar la base y definir cómo cobrarás en este turno.</Text>
                </div>
                <Text as='span' className={styles.stepBadge}>Paso {step + 1} de 3</Text>
            </header>
            <div className={styles.stepperWrap}>
                <Stepper mode='line' active={step} steps={STEPS} ariaLabel='Progreso de apertura de caja' onClick={moveTo} />
            </div>
            {step === 0 && (
                <div className={styles.stepContent}>
                    <div className={styles.stepIntro}>
                        <Text as='h3' font='semibold'>Cuenta el dinero real</Text>
                        <Text as='p' color='gray'>No copies la base sugerida: registra las cantidades de billetes y monedas que tienes físicamente.</Text>
                    </div>
                    <div className={styles.metrics}>
                        <div><Text as='small' color='gray'>Base mínima</Text><strong>{formatCashMinor(register.minimumFloatMinor)}</strong></div>
                        <div><Text as='small' color='gray'>Base sugerida</Text><strong>{formatCashMinor(register.defaultFloatMinor)}</strong></div>
                        <div><Text as='small' color='gray'>Total contado</Text><strong>{formatCashMinor(countedMinor)}</strong></div>
                    </div>
                    <div className={styles.denominationContainer}>
                        <CashDenominationCounter value={counts} onChange={onCountsChange} disabled={disabled || submitting} />
                    </div>
                </div>
            )}
            {step === 1 && (
                <CashPaymentSetup methods={methods} selectedIds={selectedPaymentIds} onSelectedChange={onSelectedPaymentChange} mode='opening' disabled={disabled || submitting || !methodsReady} canClassify={canClassify} onClassify={onClassify} onManageMethods={onManageMethods} />
            )}
            {step === 2 && (
                <div className={styles.stepContent}>
                    <div className={styles.stepIntro}>
                        <Text as='h3' font='semibold'>Documenta el origen de la base</Text>
                        <Text as='p' color='gray'>Este dinero no es una venta. Para mantener trazabilidad, registra de dónde proviene.</Text>
                    </div>
                    <div className={styles.originGrid}>
                        <div className={styles.originFields}>
                            <NewSelect title='Procedencia del fondo' name='source' value={source} options={originOptions} getOptionValue={option => option.id} getOptionLabel={option => option.name} getOptionDisabled={option => Boolean(option.disabled)} autoSelectDefault={false} clearable={false} disabled={disabled || submitting || forcePrevious} onValueChange={value => {
                                const option = originOptions.find(item => item.id === value && !item.disabled);
                                if (option) {onSourceChange(option.id);}
                            }} />
                            {forcePrevious && <AlertInfo type='info' message='El turno anterior conserva efectivo. Debes verificar esa base antes de abrir una nueva caja.' />}
                            {source === 'PREVIOUS_SESSION' && (
                                <div className={styles.previousInfo} role='status'>
                                    <Text as='span' color='gray'>Fondo anterior registrado</Text>
                                    <strong>{formatCashMinor(previousRetainedMinor)}</strong>
                                    <Text as='small'>Si el conteo es diferente, explica el motivo en observaciones.</Text>
                                </div>
                            )}
                            {source !== 'PREVIOUS_SESSION' && (
                                <InputHooks name='reference' title='Referencia del fondo *' required value={reference} disabled={disabled || submitting} error={visibleIssue?.field === 'reference'} messageError={visibleIssue?.field === 'reference' ? visibleIssue.message : 'Documenta el origen del dinero.'} info='Obligatorio para Tesorería u Otro origen documentado.' placeholder='Ej.: Recibo de tesorería 0045' {...{ maxLength: 200, 'aria-label': 'Referencia del fondo' }} onChange={e => onReferenceChange(e.target.value.slice(0, 200))} />
                            )}
                            <InputHooks name='notes' title={notesRequired ? 'Observaciones *' : 'Observaciones (opcionales)'} as='textarea' type='textarea' required={notesRequired} value={notes} disabled={disabled || submitting} error={visibleIssue?.field === 'notes'} messageError={visibleIssue?.field === 'notes' ? visibleIssue.message : 'Explica la diferencia del fondo.'} placeholder='Información adicional sobre la apertura' {...{ maxLength: 1000, rows: 3, 'aria-label': 'Observaciones' }} onChange={e => onNotesChange(e.target.value.slice(0, 1000))} />
                        </div>
                        <aside className={styles.openingReview}>
                            <Text as='h3' font='semibold'>Resumen del turno</Text>
                            <dl>
                                <div><dt>Caja</dt><dd>{register.name}</dd></div>
                                <div><dt>Fondo inicial</dt><dd>{formatCashMinor(countedMinor)}</dd></div>
                                <div><dt>Medios habilitados</dt><dd>{availableNames.length} seleccionados</dd></div>
                            </dl>
                            <ul className={styles.reviewMethods}>{availableNames.map((name, index) => <li key={`${name}-${index}`}>{name}</li>)}</ul>
                            <Text as='p' color='gray'>Esta selección se guardará en la sesión. Solo los medios elegidos aparecerán en el POS.</Text>
                        </aside>
                    </div>
                </div>
            )}
            {visibleIssue && <AlertInfo type='error' message={visibleIssue.message} />}
            {serverError && <AlertInfo type='error' message={serverError} />}
            <footer className={styles.wizardActions}>
                <Button type='button' title='Volver' primary={false} className={styles.secondary} onClick={() => moveTo(step - 1)} disabled={step === 0 || disabled || submitting}>Volver</Button>
                <Text as='small' color='gray'>Los datos se conservan al cambiar de paso.</Text>
                {step < 2 ? (
                    <Button type='button' title='Continuar' primary className={styles.primary} onClick={() => moveTo(step + 1)} disabled={disabled || submitting}>Continuar</Button>
                ) : (
                    <Button type='button' title='Confirmar apertura' primary className={styles.primary} onClick={submit} disabled={disabled || submitting} loading={submitting}>
                        {submitting ? 'Registrando apertura…' : `Confirmar apertura · ${formatCashMinor(countedMinor)}`}
                    </Button>
                )}
            </footer>
        </section>
    );
}
