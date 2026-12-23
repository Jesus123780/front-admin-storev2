'use client';
import {
 buildDeliveryUpdate, changeDraftMode, DELIVERY_MODE_INFO, DELIVERY_MODES, deliveryAdminError, editDeliveryDraft, formatDeliveryMoney, initialDeliveryDraft, normalizeDeliveryDraft, useDeliveryMethodMutations, useGetAllDeliveryMethods, useStore 
} from 'npm-pkg-hook';
import {
 AmountInput, Button, EmptyData, getCurrencySymbol, Icon, InputHooks, InputQuery, NewSelect, SegmentedControl, StatusTag, ToggleSwitch 
} from 'pkg-components';
import type { FormEvent } from 'react';
import {
 useEffect, useMemo, useRef, useState 
} from 'react';

import styles from './styles.module.css';
export type DeliveryMode = 'NONE' | 'MERCHANT' | 'MERCHANT_EXTERNAL' | 'THIRD_PARTY_COLLECTED' | 'THIRD_PARTY_DIRECT' | 'MERCHANT_SUBSIDIZED' | 'MERCHANT_SUBSIDIZED_EXTERNAL';
export interface DeliveryMethod {
    id: string;
    code: string;
    name: string;
    mode: DeliveryMode;
    providerType: 'NONE' | 'OWN' | 'THIRD_PARTY';
    defaultFee: string | null;
    allowFeeOverride: boolean;
    active: boolean;
    revision: number;
}
export interface DeliveryDraft {
    methodId: string;
    customerFee: string;
    providerCost: string;
    providerName: string;
    providerRef: string;
}
export interface DeliveryInput {
    methodId: string;
    expectedRevision: number;
    customerFee?: string;
    providerCost?: string;
    providerName?: string;
    providerRef?: string;
}
export interface DeliveryQuote {
    methodId: string;
    methodRevision: number;
    mode: DeliveryMode;
    methodName: string;
    providerType: DeliveryMethod['providerType'];
    currency: string;
    policyVersion: number;
    customerFee: string;
    providerCost: string | null;
    posCharge: string;
    externalCharge: string;
    merchantRevenue: string;
    thirdPartyPayable: string;
    merchantCost: string | null;
    providerName: string | null;
    providerRef: string | null;
}
export type DeliveryTotals = {
    merchandiseNet: string;
    posCharge: string;
    checkoutTotal: string;
    customerTotal: string;
    merchantRevenue: string;
    externalCharge: string;
    thirdPartyPayable: string;
    merchantCost: string | null;
};
export type DeliveryParty = 'NONE' | 'MERCHANT' | 'PROVIDER';
export interface ManagedDeliveryMethod extends DeliveryMethod {
    idStore: string;
    collector: DeliveryParty;
    beneficiary: DeliveryParty;
    defaultFeeMinor: string | null;
    createdAt: string;
    updatedAt: string;
}
export interface CreateDeliveryMethodInput {
    code: string;
    name: string;
    mode: DeliveryMode;
    defaultFee: string | null;
    allowFeeOverride: boolean;
    active: boolean;
}
export type UpdateDeliveryMethodInput = Partial<Pick<CreateDeliveryMethodInput, 'name' | 'defaultFee' | 'allowFeeOverride' | 'active'>>;
export interface UpdateDeliveryMethodVariables {
    id: string;
    expectedRevision: number;
    input: UpdateDeliveryMethodInput;
}
export type DeliveryMethodDraft = Omit<CreateDeliveryMethodInput, 'defaultFee'> & {
    defaultFee: string;
    variableFee: boolean;
};
type Sort = 'DEFAULT' | 'NAME' | 'ACTIVE';
const FILTERS = [['ALL', 'Todos'], ['ACTIVE', 'Activos'], ['INACTIVE', 'Inactivos']] as const;
type Option<V extends string = string> = { value: V; label: string };
const SORT_OPTIONS: Option<Sort>[] = [{ value: 'DEFAULT', label: 'Orden original' }, { value: 'NAME', label: 'Nombre A–Z' }, { value: 'ACTIVE', label: 'Activos primero' }];
type FeeChoice = 'MANUAL' | 'FIXED' | 'SUGGESTED';
const FEE_OPTIONS: Option<FeeChoice>[] = [{ value: 'MANUAL', label: 'Definir durante la venta' }, { value: 'FIXED', label: 'Tarifa fija' }, { value: 'SUGGESTED', label: 'Tarifa sugerida (editable en caja)' }];
const optionLabel = (option: Option) => option.label;
const optionValue = (option: Option) => option.value;
const collator = new Intl.Collator('es-CO', { sensitivity: 'base', numeric: true });
type Filter = 'ALL' | 'ACTIVE' | 'INACTIVE';
type Editor = {
    kind: 'create';
} | {
    kind: 'edit';
    original: ManagedDeliveryMethod;
};
type Notice = {
    kind: 'success' | 'error' | 'info';
    text: string;
} | null;
const feeLabel = (m: ManagedDeliveryMethod) => m.defaultFee === null ? 'Tarifa en caja' : DELIVERY_MODE_INFO[m.mode].free ? 'Sin cobro al cliente' : m.allowFeeOverride ? 'Tarifa sugerida' : 'Tarifa fija';
const term = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
function DeliveryMethodsManager({ storeId }: {
    storeId: string;
}) {
    const catalog = useGetAllDeliveryMethods(storeId);
    const writes = useDeliveryMethodMutations(storeId);
    const [filter, setFilter] = useState<Filter>('ALL'), [search, setSearch] = useState('');
    const [sort, setSort] = useState<Sort>('DEFAULT');
    const [editor, setEditor] = useState<Editor | null>(null), [draft, setDraft] = useState<DeliveryMethodDraft>(() => initialDeliveryDraft());
    const [notice, setNotice] = useState<Notice>(null), [confirmation, setConfirmation] = useState<ManagedDeliveryMethod | null>(null);
    const [saving, setSaving] = useState(false);
    // Sesión de edición: remonta el editor en cada apertura para que los controles no controlados (AmountInput) muestren el borrador nuevo.
    const [session, setSession] = useState(0);
    const actionLock = useRef(false), editorRef = useRef<HTMLElement | null>(null), titleRef = useRef<HTMLParagraphElement | null>(null);
    const locked = saving || writes.busy;
    const rows = useMemo(() => {
        const query = term(search);
        const result = catalog.methods.filter(m => (filter === 'ALL' || m.active === (filter === 'ACTIVE')) &&
            term(`${m.name} ${m.code} ${DELIVERY_MODE_INFO[m.mode].label}`).includes(query));
        if (sort === 'NAME')
            {result.sort((a, b) => collator.compare(a.name, b.name));}
        if (sort === 'ACTIVE')
            {result.sort((a, b) => Number(b.active) - Number(a.active) || collator.compare(a.name, b.name));}
        return result;
    }, [catalog.methods, filter, search, sort]);
    const resetFilters = () => { setFilter('ALL'); setSearch(''); setSort('DEFAULT'); };
    const active = catalog.methods.filter(m => m.active).length;
    const selected = editor?.kind === 'edit' ? editor.original : null;
    const fresh = selected ? catalog.methods.find(m => m.id === selected.id) : null;
    const stale = !!selected && catalog.ready && (!fresh || fresh.revision !== selected.revision);
    const info = DELIVERY_MODE_INFO[draft.mode];
    useEffect(() => { if (editor) {
        editorRef.current?.focus({ preventScroll: true });
        editorRef.current?.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    } }, [editor]);
    const closeEditor = () => { setEditor(null); titleRef.current?.focus(); };
    const startCreate = () => { if (locked || !catalog.ready)
        {return;} setNotice(null); setDraft(initialDeliveryDraft()); setEditor({ kind: 'create' }); setSession(n => n + 1); };
    const startEdit = (m: ManagedDeliveryMethod) => { if (locked || !catalog.ready)
        {return;} setNotice(null); setDraft(editDeliveryDraft(m)); setEditor({ kind: 'edit', original: m }); setSession(n => n + 1); };
    const patch = <K extends keyof DeliveryMethodDraft,>(key: K, value: DeliveryMethodDraft[K]) => setDraft(current => ({ ...current, [key]: value }));
    async function run(work: () => Promise<void>) {
        if (actionLock.current || !catalog.ready) {
            return;
        }
        actionLock.current = true;
        setSaving(true);
        setNotice(null);
        try {
            await work();
        }
        catch (error) {
            const failure = deliveryAdminError(error);
            setNotice({ kind: 'error', text: failure.message });
            if (failure.code === 'DELIVERY_CONFLICT') {
                setConfirmation(null);
                catalog.refresh();
            }
        }
        finally {
            actionLock.current = false;
            setSaving(false);
        }
    }
    const save = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!editor || locked || stale) {
            return;
        }
        void run(async () => {
            if (editor.kind === 'create') {
                const input = normalizeDeliveryDraft(draft);
                if (catalog.methods.some(m => m.code === input.code)) {
                    throw new Error('Ya existe un método con ese código.');
                }
                await writes.create(input);
                setNotice({ kind: 'success', text: 'Método de entrega creado.' });
            }
            else {
                const changes = buildDeliveryUpdate(editor.original, draft);
                if (!Object.keys(changes).length) {
                    setNotice({ kind: 'info', text: 'No hay cambios para guardar.' });
                    return;
                }
                await writes.update(editor.original, changes);
                setNotice({ kind: 'success', text: 'Configuración actualizada.' });
            }
            closeEditor();
        });
    };
    const toggle = (m: ManagedDeliveryMethod) => { if (locked || !catalog.ready || m.mode === 'NONE') {
        return;
    } setNotice(null); setConfirmation(m); };
    const confirmToggle = () => {
        const m = confirmation;
        if (!m || locked) {
            return;
        }
        const latest = catalog.methods.find(item => item.id === m.id);
        if (!latest || latest.revision !== m.revision) {
            setConfirmation(null);
            setNotice({ kind: 'error', text: 'La configuración cambió. Revisa el método antes de continuar.' });
            catalog.refresh();
            return;
        }
        void run(async () => { await writes.setActive(m, !m.active); setConfirmation(null); setNotice({ kind: 'success', text: m.active ? 'Método desactivado. Las ventas históricas no cambian.' : 'Método activado. Ya está disponible en el POS.' }); });
    };
    return <main className={styles.page}>
   <header className={styles.heading}>
     <div><p ref={titleRef} tabIndex={-1}>Controla cómo se cobran y distribuyen los domicilios de tu comercio.</p></div>
     <div className={styles.actions}><Button type='button' iconName='IconReload' iconSize={16} borderRadius='10px' padding='9px 14px' loading={catalog.loading} onClick={catalog.refresh} disabled={locked || catalog.loading}>Actualizar</Button><Button primary type='button' iconName='IconPlus' iconSize={16} borderRadius='10px' padding='10px 18px' onClick={startCreate} disabled={locked || !catalog.ready}>Nuevo método</Button></div>
   </header>
   {notice && <div className={`${styles.notice} ${notice.kind === 'error' ? styles.error : notice.kind === 'success' ? styles.success : ''}`} role={notice.kind === 'error' ? 'alert' : 'status'}><span>{notice.text}</span><Button type='button' iconName='IconClose' iconSize={16} padding='6px' aria-label='Cerrar mensaje' title='Cerrar mensaje' onClick={() => setNotice(null)} /></div>}
   {catalog.error && <div className={`${styles.notice} ${styles.error}`} role='alert'><div><strong>{catalog.error.code === 'FORBIDDEN' ? 'Acceso administrativo requerido' : 'No se pudo consultar el catálogo'}</strong><p>{catalog.error.message}</p>{catalog.error.code === 'FORBIDDEN' && <p>Solicita al administrador los permisos de gestión de entregas.</p>}</div><Button type='button' borderRadius='10px' padding='9px 14px' onClick={catalog.refresh}>Reintentar</Button></div>}
   <section className={styles.metrics} aria-label='Resumen de modalidades' aria-busy={catalog.loading}>
     {([
            { key: 'ALL', label: 'Métodos configurados', value: catalog.methods.length, icon: 'IconBoxes', hint: 'Catálogo completo' },
            { key: 'ACTIVE', label: 'Disponibles en POS', value: active, icon: 'IconSuccess', hint: 'Habilitados para ventas' },
            { key: 'INACTIVE', label: 'Inactivos', value: catalog.methods.length - active, icon: 'IconPower', hint: 'Fuera del punto de venta' }
        ] as const).map(item => <button type='button' className={styles.metric} key={item.key} data-kind={item.key} aria-pressed={filter === item.key} disabled={!catalog.ready} onClick={() => setFilter(item.key)}>
       <span className={styles.metricIcon} aria-hidden='true'><Icon color='currentColor' icon={item.icon} size={20}/></span>
       <span>{item.label}</span><strong>{catalog.ready ? item.value : '—'}</strong><small>{item.hint}</small>
     </button>)}
   </section>
   <div className={styles.layout}>
     <section className={styles.catalog} aria-labelledby='delivery-list-title'>
       <header className={styles.catalogHead}><div><h2 id='delivery-list-title'>Modalidades</h2><p>Los cambios se aplican a nuevas ventas.</p></div><span className={styles.count} aria-live='polite'>{catalog.ready ? `${rows.length} métodos` : '—'}</span></header>
       <div className={styles.filters}>
         <div className={styles.search} role='search'><InputQuery aria-label='Buscar método' name='delivery-search' autoComplete='off' placeholder='Buscar nombre o código…' dataForm={{ search }} handleChange={event => setSearch(event.target.value)} onKeyDown={event => { if (event.key === 'Escape' && search) {setSearch('');} }}/></div>
         <div className={styles.filterRow}>
           <SegmentedControl className={styles.tabs} ariaLabel='Filtrar por estado' value={filter} options={FILTERS.map(([value, label]) => ({ value, label }))} onChange={setFilter}/>
           <div className={styles.sort}><NewSelect<Option<Sort>> name='delivery-sort' ariaLabel='Ordenar métodos' autoSelectDefault={false} options={SORT_OPTIONS} getOptionLabel={optionLabel} getOptionValue={optionValue} value={sort} onValueChange={value => setSort((value || 'DEFAULT') as Sort)}/></div>
         </div>
         {(search || filter !== 'ALL' || sort !== 'DEFAULT') && <Button type='button' className={styles.clear} iconName='IconCancel' iconSize={16} borderRadius='10px' padding='8px 10px' onClick={resetFilters}>Restablecer filtros</Button>}
       </div>
       {catalog.loading && !catalog.ready && <div className={styles.skeletons} role='status'><span className={styles.srOnly}>Consultando métodos de entrega…</span>{[0, 1, 2].map(i => <div key={i} className={styles.skeleton} aria-hidden='true'><b /><span /><span /></div>)}</div>}
       {catalog.ready && rows.length === 0 && <div className={styles.empty} role='status'><EmptyData variant='surprised' height={220} width={220} title='No hay métodos con este filtro' description='Prueba otra búsqueda o crea un método personalizado.' showAction={Boolean(search) || filter !== 'ALL'} actionLabel='Ver todos los métodos' onClick={resetFilters} /></div>}
       {catalog.ready && rows.map(m => {
            const meta = DELIVERY_MODE_INFO[m.mode];
            const isBase = m.mode === 'NONE';
            return <article key={m.id} className={`${styles.method} ${selected?.id === m.id ? styles.selected : ''}`} data-active={m.active}>
         <div className={styles.methodTop}><div className={styles.icon} aria-hidden='true'><Icon color='currentColor' icon={isBase ? 'home' : 'IconDelivery'} size={22}/></div><div className={styles.methodTitle}><h3>{m.name}</h3><small>{m.code} · v{m.revision}</small></div><StatusTag size='sm' tone={m.active ? 'success' : 'expired'} label={m.active ? 'Activo' : 'Inactivo'}/></div>
         <p className={styles.description}>{meta.description}</p><dl className={styles.details}><div><dt>{feeLabel(m)}</dt><dd>{formatDeliveryMoney(m.defaultFee)}</dd></div><div><dt>Recauda</dt><dd>{meta.collector}</dd></div><div><dt>Beneficiario</dt><dd>{meta.beneficiary}</dd></div></dl>
         <div className={styles.methodFooter}><Button type='button' iconName='IconEdit' iconSize={16} borderRadius='10px' padding='9px 14px' disabled={locked || !catalog.ready} onClick={() => startEdit(m)}>Editar</Button><div className={styles.switch} title={isBase ? 'El retiro siempre está disponible' : undefined}><ToggleSwitch id={`delivery-active-${m.id}`} size='small' successColor='green' checked={m.active} disabled={locked || isBase} ariaLabel={isBase ? `${m.name}: siempre activo` : `${m.active ? 'Desactivar' : 'Activar'} ${m.name}`} label={isBase ? 'Siempre activo' : m.active ? 'Desactivar' : 'Activar'} onChange={() => toggle(m)}/></div></div>
       </article>;
        })}
     </section>
     {editor ? <section key={session} className={styles.editor} ref={editorRef} onKeyDown={e => { if (e.key === 'Escape' && !locked) {
            e.stopPropagation();
            closeEditor();
        } }} tabIndex={-1} aria-labelledby='edit-delivery-title'>
       <header className={styles.editorHead}><div><p className={styles.eyebrow}>{editor.kind === 'create' ? 'NUEVA MODALIDAD' : 'CONFIGURACIÓN'}</p><h2 id='edit-delivery-title'>{editor.kind === 'create' ? 'Crear método' : 'Editar método'}</h2><p className={styles.editorSubtitle}>{editor.kind === 'create' ? 'Configura cómo se cobrará la entrega.' : editor.original.name}</p></div><Button type='button' iconName='IconClose' iconSize={18} padding='8px 10px' borderRadius='10px' aria-label='Cerrar editor' title='Cerrar editor' disabled={locked} onClick={closeEditor}/></header>
       {stale && <div role='alert' className={`${styles.notice} ${styles.error}`}><div>La configuración cambió mientras editabas. Carga la última revisión antes de guardar.</div><Button type='button' borderRadius='10px' padding='9px 14px' onClick={() => fresh ? startEdit(fresh) : closeEditor()}>{fresh ? 'Cargar revisión' : 'Cerrar'}</Button></div>}
       <form onSubmit={save}><fieldset disabled={locked || !catalog.ready || stale} className={styles.fields}>
         <InputHooks id='delivery-name' name='delivery-name' title='Nombre' required maxLength={120} value={draft.name} onChange={event => patch('name', event.target.value)} placeholder='Ej. Domicilio zona norte'/>
         <div className={styles.field}><InputHooks id='delivery-code' name='delivery-code' title='Código' required maxLength={48} readOnly={editor.kind === 'edit'} aria-describedby='delivery-code-hint' value={draft.code} onChange={event => patch('code', event.target.value.toUpperCase())} placeholder='DOMICILIO_NORTE'/><small id='delivery-code-hint'>Identificador único. No se puede cambiar después de crear.</small></div>
         <NewSelect<Option<DeliveryMode>> id='delivery-mode' name='delivery-mode' title='Modalidad financiera' autoSelectDefault={false} disabled={locked || !catalog.ready || stale || editor.kind === 'edit'} options={(DELIVERY_MODES as DeliveryMode[]).filter(mode => mode !== 'NONE' || editor.kind === 'edit' && draft.mode === 'NONE').map(mode => ({ value: mode, label: DELIVERY_MODE_INFO[mode].label }))} getOptionLabel={optionLabel} getOptionValue={optionValue} value={draft.mode} onValueChange={value => { if (value) {setDraft(d => changeDraftMode(d, value as DeliveryMode));} }}/>
         <div className={styles.explainer}><strong>{info.label}</strong><p>{info.description}</p><dl><div><dt>Cobra</dt><dd>{info.collector}</dd></div><div><dt>Recibe</dt><dd>{info.beneficiary}</dd></div></dl></div>
         {info.free ? <p className={styles.zeroFee}>Tarifa del cliente: <strong>$ 0,00</strong>. No se modifica en caja.</p> : <><NewSelect<Option<FeeChoice>> id='delivery-fee-type' name='delivery-fee-type' title='Tipo de tarifa' autoSelectDefault={false} disabled={locked || !catalog.ready || stale} options={FEE_OPTIONS} getOptionLabel={optionLabel} getOptionValue={optionValue} value={draft.variableFee ? 'MANUAL' : draft.allowFeeOverride ? 'SUGGESTED' : 'FIXED'} onValueChange={value => { if (!value) {return;} const choice = value as FeeChoice; setDraft(d => ({ ...d, variableFee: choice === 'MANUAL', allowFeeOverride: choice !== 'FIXED' })); }}/>{!draft.variableFee && <AmountInput key={draft.mode} id='delivery-fee' name='delivery-fee' label='Tarifa del cliente' allowDecimals decimalScale={2} decimalsLimit={2} prefix={getCurrencySymbol()} defaultValue={draft.defaultFee || undefined} onValueChange={(value: string | number | undefined) => patch('defaultFee', value === undefined || value === '' ? '' : Number(value).toFixed(2))}/>}</>}
         <div className={styles.check}><div><strong>Disponible en el POS</strong><small>Permite elegir esta modalidad al crear ventas.</small></div><ToggleSwitch id='delivery-active' size='small' successColor='green' checked={draft.active} disabled={draft.mode === 'NONE'} ariaLabel='Disponible en el POS' onChange={checked => patch('active', checked)}/></div>
         {editor.kind === 'edit' && <small>La modalidad financiera es inmutable: crea otra si necesitas cambiar quién cobra o recibe.</small>}
       </fieldset><footer className={styles.formActions}><Button type='button' borderRadius='10px' padding='10px 18px' disabled={locked} onClick={closeEditor}>Cancelar</Button><Button primary type='submit' borderRadius='10px' padding='10px 18px' loading={locked} disabled={locked || !catalog.ready || stale}>{locked ? 'Guardando…' : 'Guardar método'}</Button></footer></form>
     </section> : <aside className={styles.guide}><div className={styles.guideIcon} aria-hidden='true'><Icon color='currentColor' icon='IconInfo' size={20}/></div><p className={styles.eyebrow}>REGLAS DE RECAUDO</p><h2>El domicilio no siempre es un ingreso</h2><p>Selecciona una modalidad para configurar la tarifa, su disponibilidad y la política de cobro.</p><div className={styles.guideRow}><strong>Ingreso propio</strong><span>El comercio cobra y conserva el valor del servicio.</span></div><div className={styles.guideRow}><strong>Recaudo de terceros</strong><span>Se cobra en caja, pero se debe entregar al proveedor.</span></div><div className={styles.guideRow}><strong>Pago directo</strong><span>El envío no se suma al cobro del POS.</span></div><div className={styles.guideRow}><strong>Domicilio gratuito</strong><span>El cliente paga cero por la entrega; el costo se registra por venta.</span></div><small>No modifica ventas ya registradas ni permite eliminar su historial.</small></aside>}
   </div>
   {confirmation && <section className={styles.confirmation} role='region' aria-label='Confirmar cambio de disponibilidad'><div><strong>{confirmation.active ? '¿Desactivar' : '¿Activar'} {confirmation.name}?</strong><p>{confirmation.active ? 'Dejará de estar disponible para nuevas ventas. No afecta el historial.' : 'Los cajeros podrán seleccionarlo después de actualizar el catálogo.'}</p></div><div className={styles.actions}><Button type='button' borderRadius='10px' padding='10px 18px' disabled={locked} onClick={() => setConfirmation(null)}>Cancelar</Button><Button primary type='button' borderRadius='10px' padding='10px 18px' destructive={confirmation.active} loading={locked} disabled={locked || !catalog.ready} onClick={confirmToggle}>{locked ? 'Guardando…' : 'Confirmar'}</Button></div></section>}
 </main>;
}
export default function DeliveryMethodsPage() {
    const [store] = useStore();
    const storeId = String(store?.idStore ?? '');
    return storeId ? <DeliveryMethodsManager key={storeId} storeId={storeId}/> : <main className={styles.page}><div className={styles.empty} role='status'>Selecciona un comercio o inicia sesión para administrar sus métodos de entrega.</div></main>;
}
