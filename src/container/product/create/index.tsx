'use client';

import {
 usePathname, useRouter, useSearchParams 
} from 'next/navigation';
import {
    buildProductTaxInput,
    timeSuggestions,
    useDessert,
    useDessertWithPrice,
    useEditProduct,
    useGetOneProductsFood,
    useLogout,
    useManageQueryParams,
    useRegisterInventoryEntry,
    useSaveAvailableProduct,
    useStore,
    useTaxCategories,
} from 'npm-pkg-hook';
import {
    AmountInput,
    AwesomeModal,
    BarCodes,
    Button,
    Checkbox,
    CollapsibleSection,
    Column,
    DaySelector,
    getCurrencySymbol,
    getGlobalStyle,
    Icon,
    InputTags,
    MemoCardProductSimple,
    OptionalExtraProducts,
    OptionCards,
    StepsNav,
    Text,
} from 'pkg-components';
import InputHooks from 'pkg-components/stories/molecules/Inputs/InputHooks/InputHooks';
import { MODAL_SIZES } from 'pkg-components/stories/organisms/AwesomeModal/constanst';
import React, {
 memo, useContext, useEffect, useImperativeHandle, useRef, useState
} from 'react';

import { CatalogGallery, type CatalogGalleryHandle } from '@/components/CatalogGallery';

import { useAccess } from '../../../context/AccessContext';
import { Context } from '../../../context/Context';
import { noticeLink } from '../../../utils/routes/noticeLinks'
import { Categories } from '../../categories';
import { ExtrasProductsItems } from '../extras/ExtrasProductsItems';
import { useOpenPurchase } from '../stock-entry/useOpenPurchase';
import { ALREADY_OWNED_HELP } from '../supply-type/alreadyOwned';
import {
    PREPARATION_LABEL,
    PREPARATION_OPTIONS,
    type PreparationMode,
    type ProductSupplyType,
    SUPPLY_TYPE_LABEL,
    SUPPLY_TYPE_OPTIONS,
    toSupplyType,
} from '../supply-type/supplyType';
import { useProductPricing } from '../tax/useProductPricing';
import { backendErrorFields, translateProductResult } from './backendErrors';
import { FormProduct } from './Form';
import { StepActionButton } from './StepActionButton';
import {
    buildDetailsUpdate,
    createLatestRequest,
    createSubmitLock,
    detailsAction,
    type DetailsSnapshot,
    isDetailsDirty,
    isResumingProduct,
    resolvePrimaryAction,
    resolveProductId,
    resolveResumeOutcome,
    resolveStepMove,
    resolveStepStatuses,
    snapshotDetails,
    snapshotProduct,
    snapshotReplay,
    type StepFlowState,
} from './stepFlow';
import StockSettings from './StockSettings';
import { STOCK_MAX } from './StockSettings/stockMath';
import styles from './styles.module.css';
import {
    asksInitialUnits,
    INITIAL_UNITS_LABEL,
    initialEntryNotice,
    initialEntryOf,
    initialStockProblem,
    type InitialUnits,
    initialUnitsOptions,
    neighborStep,
    permittedAnswer,
    registerInitialEntry,
    visibleSteps,
} from './supplyFlow';
import { FoodComponentMemoProps } from './types';
import {
    BARCODE_MAX_LENGTH,
    DetailsField,
    SKU_MAX_LENGTH,
    StepValidation,
    toAmount,
    validateAvailability,
    validateDetails,
    validateExtras,
} from './validation';

const titleHeaders = [
    'DETALLES',
    'ADICIONALES',
    'COMPLEMENTOS',
    'DISPONIBILIDAD',
];
const STEP_TITLES = ['Detalles', 'Adicionales', 'Complementos', 'Disponibilidad'] as const;

interface DayConfig {
    startTime: string;
    endTime: string;
}

const DAY_NAMES: Record<number, string> = {
    0: 'domingo',
    1: 'lunes',
    2: 'martes',
    3: 'miércoles',
    4: 'jueves',
    5: 'viernes',
    6: 'sábado',
};

interface AvailabilityCheck {
    availability: boolean;
    noAvailability: boolean;
}

/**
 * FoodComponentMemo manages the product creation and editing workflow.
 */
export const FoodComponentMemo: React.FC<FoodComponentMemoProps> = ({
    active,
    check,
    checkStock,
    dataCategoriesProducts,
    errors,
    image,
    loading,
    names,
    pId,
    embedded = false,
    lockInitialStock = false,
    defaultSupplyType,
    detailsContent,
    detailsError,
    hasContextDraft,
    requestExitRef,
    onExit,
    onResetDraft,
    exitDisabled = false,
    STEPS,
    stock,
    tagsProps,
    values = {
        carProId: '',
        ProDescription: '',
        ProDescuento: '',
        ProPrice: 0,
        ValueDelivery: '',
    },
    handleChange,
    handleCheckFreeShipping,
    handleCheckStock,
    handleClick,
    handleDecreaseStock = () => { },
    handleIncreaseStock = () => { },
    handleChangeStock,
    handleRegister,
    setActive,
    setCheck: setCheckAvailableDays,
    setErrors,
    setName,
    setShowComponentModal,
    ...props
}) => {
    const router = useRouter();
    const searchParams = useSearchParams();
    const pathname = usePathname();

    const { onClickLogout } = useLogout({});

    const { getQuery, handleQuery } = useManageQueryParams();

    const { setAlertBox, sendNotification } = useContext(Context);

    const [dataStore] = useStore();
    const { categories: taxCategories } = useTaxCategories();
    const { idStore } = dataStore ?? {};

    const food = getQuery('food');

    const [showCategoryModal, setShowCategoryModal] = useState(false);
    const [openAlertClose, setOpenAlertClose] = useState(false);
    const [openModalDessert, setOpenModalDessert] = useState(true);

    const [dayConfigs, setDayConfigs] = useState<Record<number, DayConfig>>({});
    const [stockConfigValid, setStockConfigValid] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    /** true tras intentar continuar con errores: desde ahí se muestran todos los mensajes del paso. */
    const [attempted, setAttempted] = useState(false);
    /** Último estado de Detalles que el backend confirmó (null = aún no hay nada guardado). */
    const [savedDetails, setSavedDetails] = useState<DetailsSnapshot | null>(null);
    /** Paso más avanzado visitado: los anteriores se muestran como completados. */
    const [furthest, setFurthest] = useState(0);
    /** Pasos cuyos errores ya se mostraron (para pintarlos en el encabezado). */
    const [revealed, setRevealed] = useState<boolean[]>([]);
    /** Cambia al reiniciar el formulario: remonta la galería sin imágenes pendientes. */
    const [formEpoch, setFormEpoch] = useState(0);
    /** Identificador de la URL que ya no corresponde al producto en curso. */
    const [dismissedFood, setDismissedFood] = useState<string | null>(null);
    /** La consulta del producto que se retoma falló (red): se ofrece reintentar. */
    const [resumeFailed, setResumeFailed] = useState(false);
    /** Cambia al reintentar: vuelve a consultar el producto que se retoma. */
    const [resumeAttempt, setResumeAttempt] = useState(0);
    /** Unidades que ya existen al crear: el producto nace en 0 y se suman con su origen y su costo. */
    const [initialUnits, setInitialUnits] = useState<InitialUnits | null>(null);
    const [entryUnits, setEntryUnits] = useState(0);
    const [entryCost, setEntryCost] = useState('');
    /** El tipo sugerido por la pantalla que abre el formulario se aplica una vez por producto. */
    const suggestedRef = useRef(false);
    const { canOperation } = useAccess();
    const openPurchase = useOpenPurchase();
    const [registerEntry] = useRegisterInventoryEntry();
    const finishModeRef = useRef<'close' | 'another'>('close');
    const submitLock = useRef(createSubmitLock()).current;
    const latestProduct = useRef(createLatestRequest()).current;
    // Las notificaciones de la edición las emite este flujo (un solo mensaje por acción).
    const [editProductFoods] = useEditProduct({ sendNotification: () => undefined });
    // El hook devuelve una tupla sin tipar: se fija aquí el contrato que usa este flujo.
    const runEditProduct = editProductFoods as unknown as (options: { variables: { input: Record<string, unknown> } }) => Promise<{
        data?: { editProductFoods?: { success?: boolean | null; message?: string | null } | null } | null;
    }>;
    const { resetProductForm, hydrateProductForm } = props as {
        resetProductForm?: () => void;
        hydrateProductForm?: (product: Record<string, unknown>) => void;
    };

    const {
        dataTags,
        handleAddTag,
        handleRemoveTag,
        setNewTags,
        newTags,
        loadingTags,
        registerTags,
        tags,
    } = tagsProps ?? {
        dataTags: [],
        handleAddTag: () => false,
        handleRemoveTag: () => { },
        setNewTags: () => { },
        newTags: [],
        loadingTags: false,
        registerTags: () => { },
        tags: {
            tag: '',
        },
    };

    const {
        handleDaySelection,
        registerAvailableProduct,
        selectedDays,
        handleCleanSelectedDays,
        Loading: loaAvailable,
        days,
    } = useSaveAvailableProduct();

    const {
        handleCheck: handleCheckDessert,
        handleRemoveList,
        setTitle,
        loadingEditSubOptional,
        title,
        setCheck,
        dataListIds,
        data: dataLines,
        handleChangeItems,
        handleAdd,
        listSetupError,
        removeOneItem,
        editOneItem,
        editOneExtra,
        selectedItem,
        selectedExtra,
        openModalEditExtra,
        setSelectedExtra,
        setOpenModalEditExtra,
        handleAddList,
        handleCleanData,
        setData,
    } = useDessert({
        pId,
        initialData: null,
        sendNotification,
    });

    // Galería: pendiente mientras el producto no existe; editable al momento después.
    const galleryRef = useRef<CatalogGalleryHandle>(null);
    const [coverPreview, setCoverPreview] = useState<string | null>(null);
    // Secciones plegables del paso Detalles: imágenes abierta (portada), códigos y tag opcionales plegados.
    const [imagesOpen, setImagesOpen] = useState(true);
    const [codesOpen, setCodesOpen] = useState(false);

    const handleOpenModalDessert = () => {
        setOpenModalDessert((previous) => !previous);
    };

    /**
     * Updates the start or end time for a specific day.
     */
    const handleChangeAvailability = (
        day: number,
        field: 'startTime' | 'endTime',
        value: string,
    ) => {
        setDayConfigs((previous) => ({
            ...previous,
            [day]: {
                startTime: previous[day]?.startTime ?? '',
                endTime: previous[day]?.endTime ?? '',
                [field]: value,
            },
        }));
    };

    /**
     * Keeps availability modes mutually exclusive and clears obsolete schedules.
     *
     * Selecting "Siempre disponible" removes every selected day and its times.
     * Unchecking "Horarios específicos" does the same, preventing stale schedule
     * data from being sent when the form is saved.
     */
    const handleAvailabilityChange = (
        selectedOption: keyof AvailabilityCheck,
        checked: boolean,
    ) => {
        const nextState: AvailabilityCheck = {
            availability: false,
            noAvailability: false,
        };

        if (checked) {
            nextState[selectedOption] = true;
        }

        const shouldClearSchedule =
            (selectedOption === 'availability' && checked) ||
            (selectedOption === 'noAvailability' && !checked);

        if (shouldClearSchedule) {
            handleCleanSelectedDays();
            setDayConfigs({});
        }

        setCheckAvailableDays(nextState);
    };

    const propsForm = {
        handleRegister,
        setName,
        names,
        check,
        handleChange,
        values,
        dataCategoriesProducts,
        handleCheckFreeShipping,
        image,
        errors,
        handleShowCategories: () => setShowCategoryModal((previous) => !previous),
        ...props,
    };

    const [handleGetOneProduct, { dataExtra }] = useGetOneProductsFood({
        fetchOnlyProduct: false,
    });

    const {
        handleAdd: handleAddExtra,
        handleRemove,
        handleSubmit: onSubmitUpdate,
        handleLineChange,
        loading: l,
        handleFocusChange,
        handleEdit,
        setLine,
        selected,
        handleSelect,
        LineItems,
        inputRefs,
        handleCleanLines: CleanLines,
    } = useDessertWithPrice({
        sendNotification,
        setAlertBox,
        dataExtra,
    });

    const propsExtra = {
        handleAdd: handleAddExtra,
        handleRemove,
        onSubmitUpdate,
        inputRefs,
        handleSelect,
        handleEdit,
        handleLineChange,
        selected,
        pId,
        loading: l,
        setModal: () => setOpenModalDessert(false),
        modal: openModalDessert,
        handleFocusChange,
        setLine,
        LineItems,
        handleCleanLines: CleanLines,
    };

    /**
     * Closes the product workflow and clears its query parameters.
     */
    const cancelAll = () => {
        if (exitDisabled) {return;}
        resetFlow();
        if (onExit) {onExit(); return;}
        setShowComponentModal(false);
        handleClick(false);
    };

    /** Creates the input expected by the availability mutation. */
    const createFormInput = () => {
        return selectedDays.map((day: number | string) => ({
            idStore,
            // Siempre el producto en curso (nunca un identificador descartado de la URL).
            pId: productId,
            dayAvailable: Number(day),
            startDate: dayConfigs[Number(day)]?.startTime,
            endDate: dayConfigs[Number(day)]?.endTime,
        }));
    };

    /** Sends the availability mutation and handles its response. */
    const handleRegisterAvailableProduct = async (
        input: ReturnType<typeof createFormInput>,
    ): Promise<void> => {
        // El producto debe existir antes de registrar su disponibilidad.
        // Sin un pId válido la mutación falla con un error de llave foránea.
        if (input.length > 0 && !productId) {
            sendNotification({
                description:
                    'No encontramos el producto. Guarda primero los datos del producto antes de configurar su disponibilidad.',
                title: 'Error',
                backgroundColor: 'error',
            });

            return;
        }

        try {
            const response = await registerAvailableProduct({
                variables: { input },
            });

            const result = response?.data?.registerAvailableProduct;

            if (result?.success) {
                // Al cerrar el flujo se olvida el producto: se toma antes para el enlace.
                const savedProduct = productId ? String(productId) : null;
                sendSuccessNotification();

                sendNotification({
                    // Sin horarios el backend responde «No se registró el horario»: siempre disponible no es un fallo.
                    description: input.length === 0 ? 'Producto guardado. Está disponible todos los días.' : result.message,
                    title: 'Éxito',
                    backgroundColor: 'success',
                    link: savedProduct ? noticeLink.product(savedProduct) : null,
                });

                return;
            }

            // El backend puede detallar la causa en `errors`.
            const detailedError = result?.errors
                ?.map((error: { message?: string } | null) => error?.message)
                .filter(Boolean)
                .join(' ');

            const message =
                detailedError ||
                result?.message ||
                'Ha ocurrido un error al guardar los días disponibles.';

            sendNotification({
                description: message,
                title: 'Error',
                backgroundColor: 'error',
            });

            if (result?.message === 'Session expired') {
                await onClickLogout({ redirect: true });

                setAlertBox({
                    message: 'La sesión ha expirado, por favor vuelve a iniciar sesión.',
                });
            }
        } catch {
            sendNotification({
                description:
                    'No fue posible guardar la disponibilidad. Intenta nuevamente.',
                title: 'Error',
                backgroundColor: 'error',
            });
        }
    };

    /**
     * Quita `food` y `product` de la URL en una sola navegación (dos limpiezas
     * seguidas parten de la misma URL y la segunda restauraría el parámetro) y
     * deja de tratar ese identificador como producto en curso desde ya.
     */
    const clearProductQuery = () => {
        // Embebido: la URL es de la pantalla anfitriona y `food` nunca se usó.
        if (embedded) {return;}
        if (food) {setDismissedFood(food);}
        const query = new URLSearchParams(searchParams?.toString() ?? '');
        if (!query.has('food') && !query.has('product')) {return;}
        query.delete('food');
        query.delete('product');
        const queryString = query.toString();
        router.replace(queryString ? `${pathname}?${queryString}` : `${pathname}`);
    };

    /**
     * Deja el flujo como recién abierto: sin producto, identificadores,
     * imágenes pendientes, validaciones ni estados del intento anterior.
     */
    const resetFlow = () => {
        latestProduct.invalidate();
        setAttempted(false);
        setRevealed([]);
        setFurthest(0);
        setSavedDetails(null);
        setResumeFailed(false);
        setCoverPreview(null);
        setFormEpoch((previous) => previous + 1);
        handleCleanSelectedDays();
        setDayConfigs({});
        handleCleanData();
        clearProductQuery();
        setErrors({
            ProDescription: false,
            ProDescuento: false,
            ProPrice: false,
            ValueDelivery: false,
            carProId: false,
            names: '',
        });
        // Valores, nombre, inventario, tags, identificador y paso (hook del formulario).
        resetProductForm?.();
        setInitialUnits(null);
        setEntryUnits(0);
        setEntryCost('');
        suggestedRef.current = false;
        onResetDraft?.();
        setActive(STEPS.PRODUCT);
    };

    /** Tras guardar la disponibilidad: cierra el flujo o lo deja listo para otro producto. */
    const sendSuccessNotification = () => {
        const createAnother = finishModeRef.current === 'another';
        const purchase = buysNow && productKey ? { unitType: 'PRODUCT' as const, unitId: productKey, name: `${names ?? ''}`.trim() } : null;
        resetFlow();
        if (createAnother) {
            if (purchase) {
                sendNotification({
                    backgroundColor: 'warning',
                    title: 'Falta registrar la compra',
                    description: `«${purchase.name}» quedó en 0. Registra su factura en Compras para sumar las unidades.`,
                    link: { ...noticeLink.invoices, text: 'Registra su factura' },
                });
            }
            return;
        }
        if (onExit) {onExit(); return;}
        setShowComponentModal(false);
        handleClick(false);
        if (purchase) {openPurchase(purchase);}
    };

    /* ---------------------------------------------------------------
     * Validación por paso: una sola fuente de verdad para el botón,
     * el resumen del footer y los mensajes inline.
     * ------------------------------------------------------------- */
    // `food` descartado = producto de un flujo ya terminado o cancelado (la URL tarda un render en limpiarse).
    const productId = resolveProductId({
 pId, food, dismissedFood, embedded 
});
    const taxCodes = taxCategories.map(({ code }) => code);
    const freeShipping = Boolean(check?.desc);
    const pricing = useProductPricing({ taxCode: values?.taxCode, priceIncludesTax: values?.priceIncludesTax, price: values?.ProPrice });

    /* ---------------------------------------------------------------
     * Tipo de producto: abre uno de los dos caminos. Embebido (venta o catálogo del proveedor) conserva el
     * inventario simple: la pantalla anfitriona decide qué hacer con el producto.
     * ------------------------------------------------------------- */
    const supplyType = toSupplyType(values.supplyType);
    const unitsPermissions = {
        purchase: canOperation('registerDirectPurchase'),
        opening: canOperation('registerInventoryEntry') && canOperation('openInventoryValuation'),
    };
    const canEnterUnits = supplyType === 'PURCHASED'
        ? asksInitialUnits(unitsPermissions)
        : supplyType === 'PREPARED' && canOperation('registerInventoryEntry');
    /** Las unidades iniciales se registran como entrada, con su origen y su costo. */
    const usesEntry = !embedded && !productId && Boolean(checkStock) && canEnterUnits;
    const unitsAnswer = permittedAnswer(initialUnits, unitsPermissions);
    const initialStock = { supplyType, answer: unitsAnswer, units: entryUnits, cost: entryCost };
    const initialProblem = usesEntry ? initialStockProblem(initialStock) : null;
    /** Al terminar se abre la factura del proveedor. */
    const buysNow = !embedded && supplyType === 'PURCHASED' && unitsAnswer === 'BOUGHT';

    const detailsValidation = validateDetails({
            names,
            values,
            freeShipping,
            taxCodes,
            stock,
            manageStock: Boolean(checkStock),
            stockConfigValid: !checkStock || stockConfigValid,
        });

    const stepValidation: Record<number, StepValidation> = {
        [STEPS.PRODUCT]: detailsValidation.isValid && initialProblem !== null
            ? { ...detailsValidation, isValid: false, firstError: initialProblem }
            : detailsValidation,
        [STEPS.DESSERTS]: validateExtras(listSetupError),
        [STEPS.COMPLEMENTS]: { isValid: true, errors: {}, firstError: null },
        [STEPS.AVAILABILITY]: validateAvailability({
            alwaysAvailable: Boolean(check?.availability),
            specificSchedule: Boolean(check?.noAvailability),
            selectedDays,
            dayConfigs,
            dayNames: DAY_NAMES,
        }),
    };

    const currentValidation = stepValidation[active] ?? stepValidation[STEPS.COMPLEMENTS];

    /**
     * Errores inline solo para campos que el usuario ya tocó (tienen valor):
     * evita pintar el formulario en rojo al abrirlo. Los campos vacíos
     * obligatorios se informan en el resumen junto al botón.
     */
    const detailsErrors = stepValidation[STEPS.PRODUCT].errors as Partial<Record<DetailsField, string>>;
    const hasValue = (field: DetailsField): boolean => {
        if (field === 'names') {return `${names ?? ''}`.trim() !== '';}
        if (field === 'ProDescription') {return `${values?.ProDescription ?? ''}`.length > 0;}
        if (field === 'stock') {return Boolean(checkStock);}
        if (field === 'ProBarCode' || field === 'pCode') {return `${values?.[field] ?? ''}`.trim() !== '';}
        const amount = toAmount(values?.[field]);
        return amount !== null && amount !== 0;
    };
    const visibleDetailsErrors = attempted
        ? detailsErrors
        : Object.fromEntries(
            Object.entries(detailsErrors).filter(([field]) => hasValue(field as DetailsField)),
        ) as Partial<Record<DetailsField, string>>;

    /** Lleva el foco al primer campo con error del paso de detalles. */
    const focusField = (field: string | undefined): void => {
        if (!field) {return;}
        const selector = field === 'stock'
            ? '[aria-invalid="true"], input[aria-label="Unidades disponibles"]'
            : `[name="${field}"]`;
        window.requestAnimationFrame(() => {
            const scope = document.querySelector<HTMLElement>(`.${styles.product_details}`) ?? document.body;
            const target = scope.querySelector<HTMLElement>(selector);
            if (!target) {return;}
            target.scrollIntoView({ block: 'center', behavior: 'smooth' });
            target.focus({ preventScroll: true });
        });
    };

    const notifyWarning = (description: string) => {
        sendNotification({
            backgroundColor: 'warning',
            title: 'Revisa este paso',
            description,
        });
    };

    /* ---------------------------------------------------------------
     * Flujo por pasos: mismas reglas para el encabezado y el botón.
     * ------------------------------------------------------------- */
    const productKey = productId ? String(productId) : null;
    const steps = visibleSteps(supplyType, titleHeaders.length);
    const currentDetails = snapshotDetails({ names, values, freeShipping });
    // Sin producto todo está por guardar; con producto, solo lo que difiere de lo último guardado.
    const detailsDirty = productKey ? savedDetails !== null && isDetailsDirty(savedDetails, currentDetails) : true;
    const isSaving = submitting || Boolean(loading) || Boolean(loaAvailable);
    // Retomando un producto: hasta tener sus datos no se navega ni se guarda.
    const resuming = isResumingProduct({ productId: productKey, savedDetails, saving: submitting });
    const isBusy = isSaving || resuming;
    const stepCount = titleHeaders.length;
    const flowState: StepFlowState = {
        active,
        furthest: Math.max(furthest, active),
        valid: titleHeaders.map((_, step) => stepValidation[step]?.isValid ?? true),
        revealed,
        productId: productKey,
        detailsDirty,
        busy: isBusy,
    };
    const stepStatuses = resolveStepStatuses(flowState);
    const currentButton = resolvePrimaryAction({ active, productId: productKey, detailsDirty, stepCount });

    // Lectura fresca dentro de respuestas asíncronas (evita cierres obsoletos).
    const liveRef = useRef({
 active, detailsDirty, productKey, resuming 
});
    liveRef.current = {
 active, detailsDirty, productKey, resuming 
};

    const revealStep = (step: number) => {
        setRevealed((previous) => {
            const next = [...previous];
            next[step] = true;
            return next;
        });
        if (step === STEPS.PRODUCT) {setAttempted(true);}
    };

    const isOffline = (): boolean => typeof navigator !== 'undefined' && navigator.onLine === false;

    /** Crea el producto. Nunca se llama si ya existe (no genera duplicados). */
    const createProduct = async (): Promise<boolean> => {
        const response = await handleRegister();
        const result = response?.data?.updateProductFoods;

        if (!result?.success) {
            // Sin respuesta: el hook ya notificó el error de red; los datos siguen en el formulario.
            if (result) {
                sendNotification({
                    backgroundColor: 'error',
                    title: 'No se guardó el producto',
                    description: translateProductResult(result),
                });
                // El backend es la fuente de verdad: si señala un campo, se enfoca.
                focusField(backendErrorFields(result)[0]);
            }
            return false;
        }

        setAttempted(false);
        const replayed = result.replayed === true;
        const newId = result.data?.pId ? String(result.data.pId) : null;
        sendNotification(replayed
            ? {
                backgroundColor: 'warning',
                title: 'El producto ya estaba creado',
                description: 'El intento anterior sí lo guardó y no se creó otro. Revisa sus existencias al editarlo.',
                link: newId ? noticeLink.product(newId, 'editarlo') : null,
            }
            : {
                backgroundColor: 'success',
                title: 'Éxito',
                description: translateProductResult(result, 'Producto creado correctamente.'),
                link: newId ? noticeLink.product(newId) : null,
            });

        const created = result?.data ?? {};
        const createdId = created?.pId;
        // Códigos generados por el backend: se muestran y pasan a ser lo guardado.
        if (created?.pCode) {handleChange({ target: { name: 'pCode', value: created.pCode } } as never);}
        if (created?.ProBarCode) {handleChange({ target: { name: 'ProBarCode', value: created.ProBarCode } } as never);}
        const saved = {
            ...currentDetails,
            ProBarCode: created?.ProBarCode ? `${created.ProBarCode}` : currentDetails.ProBarCode,
        };
        setSavedDetails(saved);

        let synced = true;
        if (createdId) {
            // El servidor devolvió lo del primer intento: lo que se haya corregido después se guarda como edición.
            if (replayed) {
                const stored = snapshotReplay(created, currentDetails);
                synced = await updateProduct(String(createdId), stored);
                setSavedDetails(synced ? saved : stored);
            }
            // Sube las imágenes elegidas (orden y portada) ahora que el producto existe.
            const imageError = await galleryRef.current?.commit(createdId) ?? null;
            if (imageError) {
                sendNotification({
                    backgroundColor: 'warning',
                    title: 'Producto creado sin algunas imágenes',
                    description: `${imageError} Puedes agregarlas al editar el producto.`,
                });
            }
            const entry = usesEntry ? initialEntryOf(initialStock) : null;
            if (entry) {
                const registered = await registerInitialEntry(registerEntry, { unitType: 'PRODUCT', unitId: createdId, ...entry });
                if (registered.success) {
                    handleChangeStock?.(Number(registered.stock ?? entry.units));
                } else {
                    sendNotification({
                        backgroundColor: 'warning',
                        ...initialEntryNotice(registered, entry.units),
                    });
                }
            }
            // Embebido: el identificador vive en el formulario, no en la URL anfitriona.
            if (!embedded) {handleQuery('food', createdId);}
        }
        return synced;
    };

    /** Actualiza el producto existente con solo lo que cambió. */
    const updateProduct = async (id = String(productKey), saved = savedDetails): Promise<boolean> => {
        const input = buildDetailsUpdate(id, saved, currentDetails, buildProductTaxInput(values as never));
        if (!input) {
            setSavedDetails(currentDetails);
            return true;
        }
        try {
            const response = await runEditProduct({ variables: { input } });
            const result = response?.data?.editProductFoods;
            if (!result?.success) {
                sendNotification({
                    backgroundColor: 'error',
                    title: 'No se guardaron los cambios',
                    description: translateProductResult(result, 'No fue posible guardar los cambios del producto.'),
                });
                return false;
            }
            setSavedDetails(currentDetails);
            setAttempted(false);
            sendNotification({
                backgroundColor: 'success',
                title: 'Éxito',
                description: 'Cambios guardados.',
                link: noticeLink.product(id),
            });
            return true;
        } catch (error) {
            sendNotification({
                backgroundColor: 'error',
                title: 'No se guardaron los cambios',
                description: error instanceof Error && error.message
                    ? error.message
                    : 'No fue posible guardar los cambios del producto.',
            });
            return false;
        }
    };

    /** Guarda Detalles según corresponda: crear, actualizar o nada. */
    const saveDetails = async (): Promise<boolean> => {
        if (!productKey && detailsError) {
            notifyWarning(detailsError);
            return false;
        }
        const action = detailsAction(productKey, detailsDirty);
        if (action === 'none') {return true;}
        if (isOffline()) {
            sendNotification({
                backgroundColor: 'error',
                title: 'Sin conexión',
                description: 'No hay conexión a internet. Tus datos siguen aquí: vuelve a intentarlo cuando se restablezca.',
            });
            return false;
        }
        return action === 'create' ? createProduct() : updateProduct();
    };

    /**
     * Única puerta de navegación entre pasos (encabezado, «Continuar» y «Volver»).
     * El candado descarta dobles clics mientras hay un guardado en curso.
     */
    const goToStep = (target: number): Promise<void | undefined> => submitLock.run(async () => {
        const decision = resolveStepMove(flowState, target);
        if (!decision.allowed) {
            const blocked = decision.blockedBy ?? active;
            revealStep(blocked);
            notifyWarning(stepValidation[blocked]?.firstError ?? decision.reason ?? 'Completa los campos requeridos.');
            if (blocked === STEPS.PRODUCT && active === STEPS.PRODUCT) {
                focusField(Object.keys(detailsErrors).find((field) => detailsErrors[field as DetailsField]));
            }
            return;
        }
        if (target === active) {return;}
        if (target < active) {
            setActive(target);
            return;
        }

        setSubmitting(true);
        try {
            if (decision.requiresSave && !(await saveDetails())) {return;}
            setFurthest((previous) => Math.max(previous, target));
            setActive(target);
        } finally {
            setSubmitting(false);
        }
    });

    /** Último paso: guarda la disponibilidad y cierra, o deja listo otro producto. */
    const finishFlow = (mode: 'close' | 'another'): Promise<void | undefined> => submitLock.run(async () => {
        if (exitDisabled) {return;}
        if (!currentValidation.isValid) {
            revealStep(active);
            notifyWarning(currentValidation.firstError ?? 'Completa los campos requeridos.');
            return;
        }
        if (isOffline()) {
            sendNotification({
                backgroundColor: 'error',
                title: 'Sin conexión',
                description: 'No hay conexión a internet. Vuelve a intentarlo cuando se restablezca.',
            });
            return;
        }
        finishModeRef.current = mode;
        setSubmitting(true);
        try {
            // Siempre disponible = sin registros de horarios específicos.
            await handleRegisterAvailableProduct(check.noAvailability ? createFormInput() : []);
        } finally {
            finishModeRef.current = 'close';
            setSubmitting(false);
        }
    });

    const isLastStep = active === stepCount - 1;
    const handleContinue = (): void => {
        void (isLastStep ? finishFlow('close') : goToStep(neighborStep(steps, active, 1)));
    };

    /* ---------------------------------------------------------------
     * Salida del flujo: confirma solo cuando hay cambios sin guardar.
     * ------------------------------------------------------------- */
    const isProductCreated = productKey !== null;
    const hasDraft =
        hasContextDraft ||
        `${names ?? ''}`.trim() !== '' ||
        (toAmount(values?.ProPrice) ?? 0) > 0 ||
        `${values?.ProDescription ?? ''}`.trim() !== '';
    // Horario específico elegido pero aún sin guardar (solo se guarda al finalizar).
    const availabilityPending = isProductCreated && Boolean(check?.noAvailability) && selectedDays.length > 0;
    const hasUnsavedChanges = isProductCreated ? detailsDirty || availabilityPending : hasDraft;

    const handleRequestExit = () => {
        // Retomar no bloquea la salida: aún no hay nada editable que perder.
        if (isSaving || exitDisabled) {return;}
        if (hasUnsavedChanges) {
            setOpenAlertClose(true);
            return;
        }
        cancelAll();
    };

    useImperativeHandle(requestExitRef, () => handleRequestExit);

    const exitCopy = isProductCreated
        ? {
            title: '¿Salir sin guardar los cambios?',
            body: `«${names || 'Tu producto'}» ya está creado, pero hay cambios que no se han guardado y se perderán. Podrás seguir configurándolo al editarlo.`,
            confirm: 'Salir sin guardar',
            cancel: 'Seguir configurando',
        }
        : {
            title: '¿Descartar este producto?',
            body: 'Aún no se ha creado. Si sales ahora perderás los datos que ingresaste.',
            confirm: 'Descartar',
            cancel: 'Seguir editando',
        };

    // Recarga o cierre de la pestaña con cambios sin guardar: el navegador pide confirmación.
    useEffect(() => {
        if (!hasUnsavedChanges) {return undefined;}
        const warn = (event: BeforeUnloadEvent) => {
            event.preventDefault();
            event.returnValue = '';
        };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [hasUnsavedChanges]);

    /** No se pudo cargar el producto que se retoma: se avisa y se deja reintentar. */
    const notifyResumeFailed = () => {
        setResumeFailed(true);
        sendNotification({
            backgroundColor: 'error',
            title: 'No se cargó el producto',
            description: 'No fue posible cargar el producto. Revisa tu conexión e inténtalo de nuevo.',
        });
    };

    const retryResume = () => {
        setResumeFailed(false);
        setResumeAttempt((previous) => previous + 1);
    };

    /**
     * Sincroniza el formulario con el backend (fuente de verdad):
     * - al entrar a Adicionales tras crear o guardar, y
     * - al retomar un producto ya creado (p. ej. tras recargar con `?food=`).
     * Solo se aplica la respuesta más reciente y nunca pisa cambios sin guardar.
     */
    useEffect(() => {
        if (!productKey) {return;}
        const resuming = savedDetails === null;
        if (!resuming && active !== STEPS.DESSERTS && active !== STEPS.COMPLEMENTS) {return;}

        const token = latestProduct.next();
        // El hook expone la consulta como unión sin tipar: se fija el contrato que usa este flujo.
        const fetchProduct = handleGetOneProduct as unknown as (food: { pId: string }) => Promise<
            { data?: { productFoodsOne?: Record<string, unknown> | null } } | undefined
        >;
        void Promise.resolve(fetchProduct({ pId: productKey }))
            .then((response) => {
                if (!latestProduct.isLatest(token)) {return;}
                const product = response?.data?.productFoodsOne;
                const live = liveRef.current;
                const outcome = resolveResumeOutcome(response, live.productKey);
                if (outcome !== 'loaded' || !product) {
                    // Sincronización de fondo: se conserva lo que hay en pantalla.
                    if (!live.resuming) {return;}
                    // El producto de la URL ya no existe o está deshabilitado: se descarta.
                    if (outcome === 'missing' && !pId) {
                        clearProductQuery();
                        sendNotification({
                            backgroundColor: 'warning',
                            title: 'Producto no disponible',
                            description: 'El producto que estabas configurando ya no existe o fue deshabilitado. Puedes crear uno nuevo.',
                        });
                        return;
                    }
                    notifyResumeFailed();
                    return;
                }
                // El usuario volvió a Detalles y ya está editando: no se pisa lo que escribió.
                if (live.active === STEPS.PRODUCT && live.detailsDirty) {return;}
                hydrateProductForm?.(product);
                setSavedDetails(snapshotProduct(product));
            })
            .catch(() => {
                // Sin conexión o error de red: se conserva lo que hay en pantalla.
                if (latestProduct.isLatest(token) && liveRef.current.resuming) {notifyResumeFailed();}
            });
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [active, productKey, resumeAttempt]);

    const suggesting = Boolean(defaultSupplyType) && !suggestedRef.current;
    /** Primera pregunta: hasta responderla no hay formulario. Un producto ya creado sin tipo no se interrumpe. */
    const choosing = !resuming && !isProductCreated && !isSaving && active === STEPS.PRODUCT && supplyType === null && !suggesting;
    const changeSupplyType = (value: ProductSupplyType | ''): void => {
        handleChange({ target: { name: 'supplyType', value } } as unknown as React.ChangeEvent<HTMLInputElement>);
    };
    // Sugerencia del flujo que abre el formulario; no pisa lo que el usuario elija ni un producto retomado.
    useEffect(() => {
        if (!suggesting || isProductCreated) {return;}
        suggestedRef.current = true;
        if (defaultSupplyType && !supplyType) {changeSupplyType(defaultSupplyType);}
        // eslint-disable-next-line react-hooks/exhaustive-deps -- `handleChange` cambia en cada render
    }, [suggesting, supplyType, isProductCreated]);
    // Con origen y costo propios, el producto nace en 0: la entrada suma las unidades una sola vez.
    useEffect(() => {
        if (usesEntry && !submitting && Number(stock ?? 0) !== 0) {handleChangeStock?.(0);}
        // eslint-disable-next-line react-hooks/exhaustive-deps -- `handleChangeStock` cambia en cada render
    }, [usesEntry, submitting, stock]);
    const setStockControl = (on: boolean): void => {
        // El inventario de un producto ya creado no se configura desde aquí.
        if (!isProductCreated && Boolean(checkStock) !== on) {handleCheckStock?.();}
    };
    const chooseSupplyType = (next: ProductSupplyType): void => {
        changeSupplyType(next);
        // Lo preparado suele hacerse al pedirlo; por tandas se elige en la pregunta siguiente.
        setStockControl(next === 'PURCHASED');
        setCodesOpen(next === 'PURCHASED');
        setInitialUnits(null);
        setEntryUnits(0);
        setEntryCost('');
        focusField('names');
    };
    const chosenType = SUPPLY_TYPE_OPTIONS.find(({ value }) => value === supplyType);
    // Quien no puede registrar entradas (o vende desde otra pantalla) crea unidades sin costo: se le avisa.
    const showCostNote = !usesEntry && supplyType !== null && !isProductCreated && Boolean(checkStock) && Number(stock ?? 0) > 0;
    const asksUnits = usesEntry && supplyType === 'PURCHASED';
    // Lo recién comprado y lo que aún no hay quedan en 0: solo se cuentan las unidades que ya existen.
    const countsUnits = usesEntry && (supplyType === 'PREPARED' || unitsAnswer === 'HAD');
    const shownStock = usesEntry ? (countsUnits ? entryUnits : 0) : stock ?? 0;
    const changeShownStock = usesEntry ? (countsUnits ? (units: number) => { setEntryUnits(Math.min(STOCK_MAX, Math.max(0, Math.trunc(units) || 0))); } : undefined) : handleChangeStock;
    // Preparado al momento no lleva la cuenta de unidades: no hay inventario que configurar.
    const showStock = supplyType !== 'PREPARED' || Boolean(checkStock);

    const components: Record<number, React.ReactNode> = {
        0: (
            <div className={styles.product_details} data-stock={checkStock ? 'on' : 'off'}>
                <div className={styles.product_form}>
                    <div className={styles.supply_type}>
                        {chosenType && (
                            <div className={styles.supply_chosen}>
                                <Icon color={getGlobalStyle('--color-icons-primary')} icon={chosenType.icon ?? 'IconBox'} size={24} />
                                <Text as="p" size="md" weight="bold">{chosenType.title}</Text>
                                {!isProductCreated && (
                                    <Button disabled={isSaving} onClick={() => { changeSupplyType(''); }} type="button">Cambiar</Button>
                                )}
                            </div>
                        )}
                        {supplyType === 'PREPARED' && (
                            <OptionCards<PreparationMode>
                                disabled={isProductCreated}
                                label={PREPARATION_LABEL}
                                onChange={(mode) => { setStockControl(mode === 'BATCH'); }}
                                options={PREPARATION_OPTIONS}
                                value={checkStock ? 'BATCH' : 'ON_DEMAND'}
                            />
                        )}
                    </div>
                    <FormProduct {...propsForm} fieldErrors={visibleDetailsErrors} />
                </div>

                <div className={styles.product_stock}>
                    <CollapsibleSection
                        className={styles.collapsible_card}
                        title="Imágenes"
                        icon="IconFileUpload"
                        summary={coverPreview ? 'Con portada' : 'Sin imágenes'}
                        density="compact"
                        open={imagesOpen}
                        onOpenChange={setImagesOpen}
                    >
                        <CatalogGallery
                            ref={galleryRef}
                            key={productId ? `product-${productId}` : `new-product-${formEpoch}`}
                            entityType="PRODUCT"
                            entityId={productId ? String(productId) : null}
                            itemName={names}
                            title="Imágenes del producto"
                            hideTitle
                            density="compact"
                            aspect={10 / 9}
                            onCoverChange={setCoverPreview}
                        />
                    </CollapsibleSection>

                    {asksUnits && (
                        <OptionCards<InitialUnits>
                            disabled={isSaving}
                            hint={unitsAnswer === 'HAD' ? ALREADY_OWNED_HELP : undefined}
                            label={INITIAL_UNITS_LABEL}
                            onChange={setInitialUnits}
                            options={initialUnitsOptions(unitsPermissions)}
                            value={unitsAnswer}
                        />
                    )}
                    {showStock && (!asksUnits || unitsAnswer !== null) && <StockSettings
                        collapsible
                        // Con el producto creado el inventario no se cambia desde aquí: el backend
                        // solo lo mueve por entradas, ventas o ajustes de inventario.
                        disabled={isProductCreated}
                        initialStockLocked={lockInitialStock || (usesEntry && !countsUnits)}
                        handleCheckStock={handleCheckStock}
                        onStockChange={lockInitialStock ? undefined : changeShownStock}
                        onValidityChange={setStockConfigValid}
                        stock={shownStock}
                        manageStock={checkStock}
                        minStock={values.minStock ?? 0}
                        maxStock={values.maxStock ?? null}
                        onChange={(config) => {
                            handleChange({ target: { name: 'minStock', value: String(config.minStock) } });
                            handleChange({ target: { name: 'maxStock', value: config.maxStock === null ? '' : String(config.maxStock) } });
                        }}
                    />}
                    {countsUnits && (
                        <div className={styles.entry_cost}>
                            <AmountInput
                                allowNegativeValue={false}
                                decimalsLimit={2}
                                density="compact"
                                disabled={isSaving}
                                key={`${formEpoch}-${supplyType}`}
                                label={supplyType === 'PURCHASED' ? 'Costo por unidad*' : 'Costo por unidad (opcional)'}
                                name="initial-unit-cost"
                                onValueChange={(value) => { setEntryCost(String(value ?? '')); }}
                                placeholder="0"
                                prefix={getCurrencySymbol()}
                            />
                            <p className={styles.locked_note}>
                                {supplyType === 'PURCHASED' ? 'Lo que te costó cada una.' : 'Lo que te cuesta hacer una. Si lo dejas vacío, entran sin costo.'}
                            </p>
                        </div>
                    )}
                    {showCostNote && (
                        <div className={`${styles.locked_note} ${styles.purchase_note}`} role="note">
                            {supplyType === 'PURCHASED'
                                ? 'Estas unidades entran sin costo. Si las compraste, deja el inventario en 0 y registra la compra al terminar: así quedan con su costo y lo que le debes al proveedor.'
                                : 'Estas unidades entran sin costo. Si quieres llevar lo que te cuesta prepararlas, deja el inventario en 0 y súbelas después con «Las preparé».'}
                            {!lockInitialStock && handleChangeStock && (
                                <Button onClick={() => { handleChangeStock(0); }} type="button">Dejar en 0</Button>
                            )}
                        </div>
                    )}
                    {isProductCreated && (
                        <p className={styles.locked_note} role="note">
                            El inventario ya quedó registrado. Para cambiarlo usa el módulo de inventario o la edición del producto.
                        </p>
                    )}
                </div>

                <aside className={styles.product_side}>
                    <div className={styles.product_preview}>
                        <MemoCardProductSimple
                            del={false}
                            edit={false}
                            onTargetClick={() => {
                                // Plegada, la galería es `inert`: se abre antes de lanzar el selector.
                                setImagesOpen(true);
                                requestAnimationFrame(() => galleryRef.current?.openPicker());
                            }}
                            sum={Boolean(checkStock) && (!usesEntry || countsUnits)}
                            handleDecrement={usesEntry ? () => { changeShownStock?.(shownStock - 1); } : handleDecreaseStock}
                            handleIncrement={usesEntry ? () => { changeShownStock?.(shownStock + 1); } : handleIncreaseStock}
                            ProQuantity={shownStock}
                            measureUnit={(values as { measureUnit?: string | null }).measureUnit}
                            pId=""
                            tag={tags}
                            ProImage={coverPreview ?? '/images/dish-image-placeholder.png'}
                            pName={names}
                            // Precio final al consumidor: con el impuesto sumado, base + impuesto.
                            ProPrice={detailsErrors.ProPrice ? 0 : (pricing.finalPrice ?? values.ProPrice)}
                            // La vista previa refleja lo que se guardará: sin precio anterior
                            // inválido y con domicilio gratis si se marcó «Envío gratis».
                            ProDescuento={detailsErrors.ProDescuento ? 0 : values?.ProDescuento}
                            ProDescription={values.ProDescription}
                            ValueDelivery={freeShipping ? 0 : Number(toAmount(values.ValueDelivery) ?? 0)}
                        />
                    </div>
                </aside>

                <div className={styles.product_extras}>
                    <CollapsibleSection
                        className={styles.collapsible_card}
                        title="Tag"
                        subtitle="Enter crea uno · toca uno guardado para asignarlo"
                        icon="IconTag"
                        summary={tags?.tag || 'Sin tag'}
                        density="compact"
                    >
                        <div className={styles.card_body}>

                        <InputTags
                            disabled={false}
                            update={true}
                            repeatTag={false}
                            setTags={setNewTags}
                            loading={loadingTags}
                            tags={newTags}
                            registerTags={(value) => registerTags(value ?? '')}
                            sendNotification={sendNotification}
                        />

                        {Array.isArray(dataTags) && dataTags.length > 0 && (
                            <ul className={styles.tags_list} aria-label="Tags guardados">
                                {dataTags.map((tag) => {
                                    const isSelected = tags?.id === tag.id;

                                    return (
                                        <li
                                            key={tag.id}
                                            className={`${styles.tag_chip} ${isSelected ? styles.tag_chip_selected : ''}`}
                                        >
                                            <button
                                                type="button"
                                                className={styles.tag_chip_label}
                                                aria-pressed={isSelected}
                                                title={isSelected ? 'Quitar del producto' : 'Asignar al producto'}
                                                onClick={() => handleAddTag(tag.id, tag.tag)}
                                            >
                                                {isSelected && (
                                                    <Icon
                                                        icon="IconSuccess"
                                                        size={12}
                                                        color={getGlobalStyle('--color-icons-white')}
                                                    />
                                                )}
                                                {tag.tag}
                                            </button>
                                            <button
                                                type="button"
                                                className={styles.tag_chip_remove}
                                                aria-label={`Eliminar el tag ${tag.tag}`}
                                                title="Eliminar tag guardado"
                                                onClick={() => handleRemoveTag(tag)}
                                            >
                                                <Icon
                                                    icon="IconCancel"
                                                    size={12}
                                                    color={getGlobalStyle('--color-icons-gray')}
                                                />
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                        </div>
                    </CollapsibleSection>

                    <CollapsibleSection
                        className={styles.collapsible_card}
                        title="Códigos"
                        subtitle="Opcionales: se generan si quedan vacíos"
                        icon="IconBarcode"
                        summary={[values?.ProBarCode, values?.pCode].filter(Boolean).join(' · ') || 'Automáticos'}
                        density="compact"
                        // Un error en los códigos abre la sección para que se vea.
                        open={codesOpen || Boolean(visibleDetailsErrors.ProBarCode || visibleDetailsErrors.pCode)}
                        onOpenChange={setCodesOpen}
                    >
                        <div className={styles.card_body}>
                        <div className={styles.codes_grid}>
                            <div className={styles.code_field}>
                                <InputHooks
                                    density="compact"
                                    tabIndex={6}
                                    errorMessage={visibleDetailsErrors.ProBarCode ?? ''}
                                    maxLength={BARCODE_MAX_LENGTH}
                                    name="ProBarCode"
                                    onChange={handleChange}
                                    required={false}
                                    title="Código de barras"
                                    type="text"
                                    value={values?.ProBarCode ?? ''}
                                />
                            </div>
                            <div className={styles.code_field}>
                                <InputHooks
                                    density="compact"
                                    tabIndex={7}
                                    errorMessage={visibleDetailsErrors.pCode ?? ''}
                                    // El SKU se asigna al crear; después no se modifica desde este flujo.
                                    disabled={isProductCreated}
                                    maxLength={SKU_MAX_LENGTH}
                                    name="pCode"
                                    onChange={handleChange}
                                    required={false}
                                    title="SKU"
                                    type="text"
                                    value={values?.pCode ?? ''}
                                />
                            </div>
                        </div>
                        <Text size="sm" color="gray-dark">
                            Barras: EAN-13, EAN-8, UPC, CODE128 o CODE39 · SKU: p. ej. HAM-000123
                        </Text>
                        {Boolean(values?.ProBarCode) && !detailsErrors.ProBarCode && (
                            <div className={styles.barcode_preview}>
                                <BarCodes value={`${values?.ProBarCode ?? ''}`} />
                            </div>
                        )}

                        </div>
                    </CollapsibleSection>
                </div>
            </div>
        ),

        1: (
            <OptionalExtraProducts
                data={dataLines}
                dataListIds={dataListIds}
                editOneExtra={editOneExtra}
                editOneItem={(args: Omit<Parameters<typeof editOneItem>[0], 'isCustomSubOpExPid'>) => {
                    editOneItem({ ...args, isCustomSubOpExPid: true });
                }}
                handleAdd={handleAdd}
                handleAddList={handleAddList}
                handleChangeItems={handleChangeItems}
                handleCheck={handleCheckDessert}
                handleRemoveList={handleRemoveList} // editOneItem
                loadingEditSubOptional={loadingEditSubOptional}
                openModalEditExtra={openModalEditExtra}
                pId={pId}
                removeOneItem={removeOneItem}
                selectedExtra={selectedExtra}
                selectedItem={selectedItem}
                setCheck={setCheck}
                setData={setData}
                setOpenModalEditExtra={setOpenModalEditExtra}
                setSelectedExtra={setSelectedExtra}
                setTitle={setTitle}
                title={title}
                sendNotification={sendNotification}
            />
        ),

        2: (
            <div className={styles.complements_container}>
                <Button
                    onClick={handleOpenModalDessert}
                    primary
                    width="max-content"
                    iconName="IconBox"
                    iconPosition="left"
                >
                    Crear subproductos
                </Button>

                <ExtrasProductsItems
                    dataExtra={dataExtra}
                    editing={true}
                    modal={openModalDessert}
                    pId={pId}
                    propsExtra={propsExtra}
                    setModal={() => setOpenModalDessert(false)}
                />
            </div>
        ),

        3: (
            <section className={styles.container_availability}>
                <header className={styles.availability_header}>
                    <Text color="primary" size="3xl" weight="bold">
                        Disponibilidad
                    </Text>

                    <Text size="sm" color="gray-dark">
                        Configura cuándo pueden comprar este producto. Puedes mantenerlo
                        disponible todos los días o seleccionar los días y horarios de
                        atención.
                    </Text>
                </header>

                <div className={styles.availability_options}>
                    <div className={styles.availability_option}>
                        <Checkbox
                            checked={Boolean(check.availability)}
                            id="checkboxAvailability"
                            label="Siempre disponible"
                            name="availability"
                            onChange={(event) => {
                                handleAvailabilityChange('availability', event.target.checked);
                            }}
                        />

                        <Text size="sm" color="gray-dark">
                            Los clientes podrán comprar este producto sin restricciones de
                            días u horarios configurados en esta sección.
                        </Text>
                    </div>

                    <div className={styles.availability_option}>
                        <Checkbox
                            checked={Boolean(check.noAvailability)}
                            id="checkboxNoAvailability"
                            label="Horarios específicos"
                            name="noAvailability"
                            onChange={(event) => {
                                handleAvailabilityChange(
                                    'noAvailability',
                                    event.target.checked,
                                );
                            }}
                        />

                        <Text size="sm" color="gray-dark">
                            Define los días de la semana y las horas en que estará disponible
                            para tus clientes.
                        </Text>
                    </div>
                </div>

                {check.noAvailability && (
                    <section className={styles.availability_schedule}>
                        <header className={styles.availability_schedule_header}>
                            <Text size="xl" weight="bold">
                                Días y horarios
                            </Text>

                            <Text size="large" color="gray-dark-dark">
                                Selecciona los días disponibles y configura la hora de inicio y
                                finalización para cada día seleccionado.
                            </Text>
                        </header>

                        <div className={styles.availability_days_content}>
                            <Column>
                                <DaySelector
                                    days={days}
                                    handleChange={handleChangeAvailability}
                                    dayConfigs={dayConfigs}
                                    timeSuggestions={timeSuggestions}
                                    handleDaySelection={handleDaySelection}
                                    selectedDays={selectedDays}
                                />
                            </Column>
                        </div>

                        {selectedDays.length === 0 && (
                            <Text size="large" color="gray-dark">
                                Aún no has seleccionado ningún día.
                            </Text>
                        )}
                    </section>
                )}
            </section>
        ),
    };

    return (
        <>
            {/* Fuera del contenedor: `container-type` atrapa el `position: fixed` de los modales. */}
            <AwesomeModal
                customHeight="70vh"
                footer={false}
                header={false}
                onCancel={() => false}
                onConfirm={() => setShowCategoryModal(false)}
                onHide={() => setShowCategoryModal(false)}
                padding="20px"
                question={false}
                show={showCategoryModal}
                size="50%"
                zIndex={getGlobalStyle('--z-index-modal')}
            >
                <Categories />
            </AwesomeModal>

            <AwesomeModal
                btnCancel
                btnConfirm
                cancel={exitCopy.cancel}
                confirm={exitCopy.confirm}
                customHeight="auto"
                footer={true}
                header={false}
                onCancel={() => setOpenAlertClose(false)}
                onConfirm={() => {
                    setOpenAlertClose(false);
                    cancelAll();
                }}
                onHide={() => setOpenAlertClose(false)}
                padding="24px"
                question={false}
                show={openAlertClose}
                size={MODAL_SIZES.small}
                zIndex={getGlobalStyle('--z-index-high')}
            >
                <div className={styles.exit_dialog} role="alertdialog" aria-labelledby="product-exit-title">
                    <span className={styles.exit_dialog_icon} aria-hidden="true">
                        <Icon
                            icon={isProductCreated ? 'IconSuccess' : 'IconInfo'}
                            size={22}
                            color={getGlobalStyle(
                                isProductCreated ? '--color-icons-success' : '--color-icons-warning',
                            )}
                        />
                    </span>
                    <Text as="h2" id="product-exit-title" size="xl" weight="bold">
                        {exitCopy.title}
                    </Text>
                    <Text as="p" size="sm" color="gray-dark">
                        {exitCopy.body}
                    </Text>
                </div>
            </AwesomeModal>

            <div className={`${styles.food_component} ${embedded ? styles.food_component_embedded : ''}`}>
                <div className={styles.header_steps_sticky}>
                    {!choosing && <StepsNav
                        active={steps.indexOf(active)}
                        ariaLabel="Pasos del producto"
                        busy={isBusy}
                        onSelect={(step) => { void goToStep(steps[step]); }}
                        statuses={steps.map((step) => stepStatuses[step])}
                        steps={steps.map((step) => STEP_TITLES[step])}
                    />}
                </div>

                <main className={styles.container_steps}>
                    {!resuming && !choosing && active === STEPS.PRODUCT && detailsContent}
                    {resuming ? (
                        <div className={styles.resume_state} role="status" aria-live="polite">
                            <Text size="md" color="gray-dark">
                                {resumeFailed
                                    ? 'No pudimos cargar el producto. Revisa tu conexión e inténtalo de nuevo.'
                                    : 'Cargando producto…'}
                            </Text>
                            {resumeFailed && (
                                <div className={styles.resume_actions}>
                                    <Button onClick={resetFlow}>Crear un producto nuevo</Button>
                                    <Button primary onClick={retryResume}>Reintentar</Button>
                                </div>
                            )}
                        </div>
                    ) : choosing ? (
                        <div className={styles.supply_choice}>
                            <OptionCards
                                hint="Según lo que elijas, te pedimos los datos que corresponden."
                                label={SUPPLY_TYPE_LABEL}
                                onChange={chooseSupplyType}
                                options={SUPPLY_TYPE_OPTIONS}
                                value={null}
                                variant="launch"
                            />
                        </div>
                    ) : components[active] ?? null}
                </main>

                <footer className={styles.container_steps_actions}>
                    <div className={styles.actions_secondary}>
                        {pathname !== '/products' && (
                            <Button disabled={isSaving || exitDisabled} onClick={handleRequestExit}>
                                {onExit ? 'Volver al catálogo' : isProductCreated ? 'Terminar luego' : 'Cancelar'}
                            </Button>
                        )}

                        {active > STEPS.PRODUCT && (
                            <Button disabled={isBusy} onClick={() => { void goToStep(neighborStep(steps, active, -1)); }}>
                                Volver
                            </Button>
                        )}
                    </div>

                    {!choosing && <div className={styles.actions_primary}>
                        {!isBusy && !currentValidation.isValid && currentValidation.firstError && (
                            <p className={styles.step_hint} role="status" aria-live="polite">
                                <Icon
                                    icon="IconInfo"
                                    size={14}
                                    color={getGlobalStyle('--color-icons-warning')}
                                />
                                {currentValidation.firstError}
                            </p>
                        )}

                        {isLastStep && (
                            <Button disabled={isBusy || exitDisabled} onClick={() => { void finishFlow('another'); }}>
                                Guardar y crear otro producto
                            </Button>
                        )}

                        <StepActionButton
                            label={isLastStep && buysNow ? 'Finalizar y registrar la compra' : currentButton.label}
                            busyLabel={currentButton.busyLabel}
                            busy={isBusy || (isLastStep && exitDisabled)}
                            final={isLastStep}
                            onClick={handleContinue}
                        />
                    </div>}
                </footer>
            </div>
        </>
    );
};

export const FoodComponent = memo(FoodComponentMemo);
