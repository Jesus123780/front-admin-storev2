'use client';

import type { CashRegister, FinancialMethod } from 'npm-pkg-hook';
import {
 AlertInfo, Button, CashDenominationCounter, countCashMinor, formatCashMinor, Icon, InputHooks, NewSelect, ProcessStepper, Text, Tooltip 
} from 'pkg-components';
import React, {
 useEffect, useId, useMemo, useRef, useState 
} from 'react';

import styles from './cash-management.layout.module.css';
import {
 openingReferenceRequired, type OpeningSource, type OpeningStep, validateCashOpening 
} from './cash-opening-validation';
import { CashPaymentSetup } from './CashPaymentSetup';
import { advanceOnEnter } from './count-keys';

type Counts = React.ComponentProps<typeof CashDenominationCounter>['value'];
interface CashOpeningWizardProps {
    register: CashRegister;
    counts: Counts;
    onCountsChange: (counts: Counts) => void;
    methods: FinancialMethod[];
    selectedPaymentIds: string[];
    onSelectedPaymentChange: (ids: string[]) => void;
    canClassify: boolean;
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
    onSubmit: () => Promise<unknown> | void;
    onCancel?: () => void;
}
const STEPS = ['Contar efectivo', 'Medios de pago', 'Origen y confirmar'];

interface StepTitleProps {
    icon: string;
    title: string;
    help: string;
}

/** Título de paso con icono y ayuda contextual. */
const StepTitle = ({ icon, title, help }: StepTitleProps) => (
    <div className={styles.stepTitle}>
        <span aria-hidden='true' className={styles.stepIcon}><Icon color='currentColor' icon={icon} size={18} /></span>
        <Text as='h3' font='semibold'>{title}</Text>
        <Tooltip portal position='top' text={help}>
            <button aria-label={`Ayuda: ${title}`} className={styles.tooltipTrigger} type='button'><Icon color='currentColor' icon='IconInfo' size={16} /></button>
        </Tooltip>
    </div>
);

interface MetricProps {
    icon: string;
    label: string;
    help: string;
    value: string;
}

/** Métrica con icono y tooltip explicativo. */
const Metric = ({ icon, label, help, value }: MetricProps) => (
    <div className={styles.metricCard}>
        <div className={styles.metricLabel}>
            <Icon color='currentColor' icon={icon} size={16} />
            <Text as='small' className={styles.mutedText}>{label}</Text>
            <Tooltip portal position='top' text={help}>
                <button aria-label={`Ayuda: ${label}`} className={styles.tooltipTrigger} type='button'><Icon color='currentColor' icon='IconInfo' size={14} /></button>
            </Tooltip>
        </div>
        <strong>{value}</strong>
    </div>
);
export function CashOpeningWizard({ register, counts, onCountsChange, methods, selectedPaymentIds, onSelectedPaymentChange, canClassify, onManageMethods, methodsReady, source, onSourceChange, previousSessionId, previousRetainedMinor, previousReady, forcePrevious = false, reference, onReferenceChange, notes, onNotesChange, disabled = false, submitting = false, serverError, onSubmit, onCancel }: CashOpeningWizardProps) {
    const titleId = useId();
    const [step, setStep] = useState<OpeningStep>(0);
    const [attempted, setAttempted] = useState(false);
    const root = useRef<HTMLElement>(null);
    const shownStep = useRef(step);
    // El paso solo cambia por una acción de la persona: el foco pasa al título del paso nuevo.
    useEffect(() => {
        if (shownStep.current === step) {return;}
        shownStep.current = step;
        const heading = root.current?.querySelector<HTMLElement>('h3');
        if (!heading) {return;}
        heading.tabIndex = -1;
        heading.focus();
    }, [step]);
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
    const referenceRequired = openingReferenceRequired(source, countedMinor);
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
        <section className={styles.card} data-panel ref={root} aria-labelledby={titleId} aria-busy={submitting}>
            <header className={styles.openingHeading}>
                <div className={styles.headingCopy}>
                    <Text as='h2' id={titleId} className={styles.wizardTitle} font='semibold'>Abrir {register.name}</Text>
                    <Text as='p' className={styles.mutedText}>Registra la base y define cómo cobrarás en este turno.</Text>
                </div>
                {onCancel && <Button type='button' title='Cancelar apertura' primary={false} className={styles.secondary} disabled={submitting} onClick={onCancel}>Cancelar</Button>}
            </header>
            <div className={styles.stepperWrap}>
                <ProcessStepper ariaLabel='Progreso de apertura de caja' steps={STEPS.map((label, index) => ({ id: String(index), label, status: index < step ? 'done' : index === step ? 'current' : 'pending' }))} onSelect={id => moveTo(Number(id))} />
            </div>
            {step === 0 && (
                <div className={styles.stepContent}>
                    <div className={styles.stepIntro}>
                        <StepTitle icon='IconBanknote' title='Cuenta el efectivo que hay en el cajón' help='Es el dinero con el que empieza el turno. La base sugerida es solo una referencia.' />
                    </div>
                    <div className={styles.metrics}>
                        <Metric icon='IconLock' label='Base mínima' help='No se puede abrir el turno con menos de este monto.' value={formatCashMinor(register.minimumFloatMinor)} />
                        <Metric icon='IconWallet' label='Base sugerida' help='Monto que se propone dejar en la caja al abrir.' value={formatCashMinor(register.defaultFloatMinor)} />
                        <Metric icon='IconCashRegister' label='Total contado' help='Suma de lo que estás contando ahora.' value={formatCashMinor(countedMinor)} />
                    </div>
                    <div className={styles.denominations} onKeyDown={advanceOnEnter}>
                        <CashDenominationCounter value={counts} onChange={onCountsChange} disabled={disabled || submitting} />
                    </div>
                </div>
            )}
            {step === 1 && (
                <div className={styles.stepContent}>
                    <StepTitle icon='IconWallet' title='Medios de pago del turno' help='Marca los medios que aceptarás en este turno. Solo los marcados aparecen en el POS.' />
                <CashPaymentSetup methods={methods} selectedIds={selectedPaymentIds} onSelectedChange={onSelectedPaymentChange} disabled={disabled || submitting || !methodsReady} canClassify={canClassify} onManageMethods={onManageMethods} />
                </div>
            )}
            {step === 2 && (
                <div className={styles.stepContent}>
                    <div className={styles.stepIntro}>
                        <StepTitle icon='IconInvoice' title='Documenta el origen de la base' help='Indica de dónde sale el fondo inicial. Es obligatorio para la trazabilidad del turno.' />
                        <Text as='p' className={styles.mutedText}>Este dinero no es una venta. Para mantener trazabilidad, registra de dónde proviene.</Text>
                    </div>
                    <div className={styles.originGrid}>
                        <div className={styles.originFields}>
                            <NewSelect density='compact' title='Procedencia del fondo' name='source' value={source} options={originOptions} getOptionValue={option => option.id} getOptionLabel={option => option.name} getOptionDisabled={option => Boolean(option.disabled)} autoSelectDefault={false} clearable={false} disabled={disabled || submitting || forcePrevious} onValueChange={value => {
                                const option = originOptions.find(item => item.id === value && !item.disabled);
                                if (option) {onSourceChange(option.id);}
                            }} />
                            {forcePrevious && <AlertInfo type='info' message='El turno anterior conserva efectivo. Debes verificar esa base antes de abrir una nueva caja.' />}
                            {source === 'PREVIOUS_SESSION' && (
                                <div className={styles.previousInfo} role='status'>
                                    <Text as='span' className={styles.mutedText}>Fondo anterior registrado</Text>
                                    <strong>{formatCashMinor(previousRetainedMinor)}</strong>
                                    <Text as='small'>Si el conteo es diferente, explica el motivo en observaciones.</Text>
                                </div>
                            )}
                            {source !== 'PREVIOUS_SESSION' && (
                                <InputHooks density='compact' name='reference' title={referenceRequired ? 'Referencia del fondo *' : 'Referencia del fondo (opcional con base 0)'} required={referenceRequired} value={reference} disabled={disabled || submitting} error={visibleIssue?.field === 'reference'} messageError={visibleIssue?.field === 'reference' ? visibleIssue.message : 'Documenta el origen del dinero.'} info={referenceRequired ? 'Obligatorio para Tesorería u Otro origen documentado.' : 'Con base 0 no entra dinero: la referencia es opcional.'} placeholder='Ej.: Recibo de tesorería 0045' {...{ maxLength: 200, 'aria-label': 'Referencia del fondo' }} onChange={e => onReferenceChange(e.target.value.slice(0, 200))} />
                            )}
                            <InputHooks density='compact' name='notes' title={notesRequired ? 'Observaciones *' : 'Observaciones (opcionales)'} as='textarea' type='textarea' required={notesRequired} value={notes} disabled={disabled || submitting} error={visibleIssue?.field === 'notes'} messageError={visibleIssue?.field === 'notes' ? visibleIssue.message : 'Explica la diferencia del fondo.'} placeholder='Información adicional sobre la apertura' {...{ maxLength: 1000, rows: 3, 'aria-label': 'Observaciones' }} onChange={e => onNotesChange(e.target.value.slice(0, 1000))} />
                        </div>
                        <aside className={styles.openingReview}>
                            <Text as='h3' font='semibold'>Resumen del turno</Text>
                            <dl>
                                <div><dt><Icon color='currentColor' icon='IconCashRegister' size={14} /> Caja</dt><dd>{register.name}</dd></div>
                                <div><dt><Icon color='currentColor' icon='IconBanknote' size={14} /> Fondo inicial</dt><dd>{formatCashMinor(countedMinor)}</dd></div>
                                <div><dt><Icon color='currentColor' icon='IconWallet' size={14} /> Medios habilitados</dt><dd>{availableNames.length} seleccionados</dd></div>
                            </dl>
                            <ul className={styles.reviewMethods}>{availableNames.map((name, index) => <li key={`${name}-${index}`}>{name}</li>)}</ul>
                            <Text as='p' className={styles.mutedText}>Esta selección se guardará en la sesión. Solo los medios elegidos aparecerán en el POS.</Text>
                        </aside>
                    </div>
                </div>
            )}
            {visibleIssue && <AlertInfo type='error' message={visibleIssue.message} />}
            {serverError && <AlertInfo type='error' message={serverError} />}
            <footer className={styles.wizardActions}>
                {step > 0 && <Button type='button' title='Volver' primary={false} className={styles.secondary} onClick={() => moveTo(step - 1)} disabled={disabled || submitting}><Icon color='currentColor' icon='IconArrowLeft' size={14} /> Volver</Button>}
                {step < 2 ? (
                    <Button type='button' title='Continuar' primary className={styles.primary} onClick={() => moveTo(step + 1)} disabled={disabled || submitting}>Continuar <Icon color='currentColor' icon='IconArrowRight' size={14} /></Button>
                ) : (
                    <Tooltip portal position='top' text={disabled ? 'Revisa los avisos de la caja: algún dato impide abrir el turno.' : `Registra la apertura con ${formatCashMinor(countedMinor)} como fondo inicial.`}><Button type='button' title='Confirmar apertura' primary className={styles.primary} onClick={submit} disabled={disabled || submitting} loading={submitting}>
                        {submitting ? 'Registrando apertura…' : `Confirmar apertura · ${formatCashMinor(countedMinor)}`}
                    </Button></Tooltip>
                )}
            </footer>
        </section>
    );
}
