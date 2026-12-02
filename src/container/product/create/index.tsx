'use client';

import {
 usePathname, useRouter, useSearchParams 
} from 'next/navigation';
import {
    timeSuggestions,
    useDessert,
    useDessertWithPrice,
    useGetOneProductsFood,
    useLogout,
    useManageQueryParams,
    useSaveAvailableProduct,
    useStore,
    useTaxCategories,
} from 'npm-pkg-hook';
import {
    AwesomeModal,
    BarCodes,
    Button,
    Checkbox,
    Column,
    DaySelector,
    getGlobalStyle,
    HeaderSteps,
    Icon,
    InputTags,
    MemoCardProductSimple,
    OptionalExtraProducts,
    Text,
} from 'pkg-components';
import InputHooks from 'pkg-components/stories/molecules/Inputs/InputHooks/InputHooks';
import { MODAL_SIZES } from 'pkg-components/stories/organisms/AwesomeModal/constanst';
import React, {
 memo, useContext, useEffect, useRef, useState
} from 'react';

import { CatalogGallery, type CatalogGalleryHandle } from '@/components/CatalogGallery';

import { Context } from '../../../context/Context';
import { Categories } from '../../categories';
import { ExtrasProductsItems } from '../extras/ExtrasProductsItems';
import { FormProduct } from './Form';
import { StepActionButton } from './StepActionButton';
import StockSettings from './StockSettings';
import styles from './styles.module.css';
import { FoodComponentMemoProps } from './types';
import {
    DetailsField,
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
    const location = useRouter();
    const searchParams = useSearchParams();
    const pathname = usePathname();

    const { onClickLogout } = useLogout({});

    const { getQuery } = useManageQueryParams({
        router: location,
        searchParams,
    });

    const { handleQuery, handleCleanQuery } = useManageQueryParams({
        router,
        searchParams,
    });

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
        loadingCreateSubDessert,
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
        setShowComponentModal(false);
        handleClick(false);
        setActive(STEPS.PRODUCT);
        handleCleanQuery('food');
        handleCleanQuery('product');
    };

    /** Creates the input expected by the availability mutation. */
    const createFormInput = () => {
        return selectedDays.map((day: number | string) => ({
            idStore,
            pId: pId || food,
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
        if (input.length > 0 && !(pId || food)) {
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
                sendSuccessNotification();

                sendNotification({
                    description: result.message,
                    title: 'Éxito',
                    backgroundColor: 'success',
                });

                return;
            }

            // El backend puede detallar la causa en `errors`.
            const detailedError = result?.errors
                ?.map((error) => error?.message)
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

    /** Resets the form after successfully saving the product. */
    const sendSuccessNotification = () => {
        setShowComponentModal(false);
        handleClick(false);
        setActive(0);
        handleCleanSelectedDays();

        setCheckAvailableDays({
            availability: true,
            noAvailability: false,
        });

        setDayConfigs({});
        handleCleanData({});

        setErrors({
            ProDescription: false,
            ProDescuento: false,
            ProPrice: false,
            ValueDelivery: false,
            carProId: false,
            names: '',
        });
    };

    /* ---------------------------------------------------------------
     * Validación por paso: una sola fuente de verdad para el botón,
     * el resumen del footer y los mensajes inline.
     * ------------------------------------------------------------- */
    const productId = pId || food;
    const taxCodes = taxCategories.map(({ code }) => code);
    const freeShipping = Boolean(check?.desc);

    const stepValidation: Record<number, StepValidation> = {
        [STEPS.PRODUCT]: validateDetails({
            names,
            values,
            freeShipping,
            taxCodes,
            stockConfigValid: !checkStock || stockConfigValid,
        }),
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
        if (field === 'stock') {return false;}
        const amount = toAmount(values?.[field]);
        return amount !== null && amount !== 0;
    };
    const visibleDetailsErrors = Object.fromEntries(
        Object.entries(detailsErrors).filter(([field]) => hasValue(field as DetailsField)),
    ) as Partial<Record<DetailsField, string>>;

    const notifyWarning = (description: string) => {
        sendNotification({
            backgroundColor: 'warning',
            title: 'Revisa este paso',
            description,
        });
    };

    const submitDetails = async (): Promise<void> => {
        const response = await handleRegister();
        const result = response?.data?.updateProductFoods;

        if (!result?.success) {
            const messages = (result?.errors ?? [])
                .map((item: { message?: string }) => item?.message)
                .filter(Boolean);

            sendNotification({
                backgroundColor: 'error',
                title: 'Error',
                description:
                    messages.join(' ') ||
                    result?.message ||
                    'No fue posible guardar los datos del producto.',
            });
            return;
        }

        sendNotification({
            backgroundColor: 'success',
            title: 'Éxito',
            description: result.message,
        });

        const createdId = result?.data?.pId;
        if (createdId) {
            // Sube las imágenes elegidas (orden y portada) ahora que el producto existe.
            const imageError = await galleryRef.current?.commit(createdId) ?? null;
            if (imageError) {
                sendNotification({
                    backgroundColor: 'warning',
                    title: 'Producto creado sin algunas imágenes',
                    description: `${imageError} Puedes agregarlas al editar el producto.`,
                });
            }
            handleQuery('food', createdId);
        }

        setActive(STEPS.DESSERTS);
    };

    /** Avanza el paso actual solo si su validación pasa. */
    const runStep = async (): Promise<void> => {
        if (!currentValidation.isValid) {
            notifyWarning(currentValidation.firstError ?? 'Completa los campos requeridos.');
            return;
        }

        switch (active) {
            case STEPS.PRODUCT:
                await submitDetails();
                return;

            case STEPS.DESSERTS:
                if (!productId) {
                    notifyWarning('No encontramos el producto. Vuelve a abrir el formulario.');
                    return;
                }
                setActive(STEPS.COMPLEMENTS);
                return;

            case STEPS.COMPLEMENTS:
                setActive(STEPS.AVAILABILITY);
                return;

            case STEPS.AVAILABILITY:
                // Siempre disponible = sin registros de horarios específicos.
                await handleRegisterAvailableProduct(
                    check.noAvailability ? createFormInput() : [],
                );
                return;

            default:
        }
    };

    /** Ejecuta el paso bloqueando el botón hasta que termine (sin doble envío). */
    const handleContinue = async (): Promise<void> => {
        if (submitting) {return;}
        setSubmitting(true);
        try {
            await runStep();
        } finally {
            setSubmitting(false);
        }
    };

    const stepButton: Record<number, { label: string; busyLabel: string }> = {
        [STEPS.PRODUCT]: { label: 'Crear y continuar', busyLabel: 'Creando producto…' },
        [STEPS.DESSERTS]: { label: 'Continuar', busyLabel: 'Cargando…' },
        [STEPS.COMPLEMENTS]: { label: 'Continuar', busyLabel: 'Cargando…' },
        [STEPS.AVAILABILITY]: { label: 'Guardar y finalizar', busyLabel: 'Guardando…' },
    };

    const currentButton = stepButton[active] ?? stepButton[STEPS.DESSERTS];
    const isBusy = submitting || Boolean(loading) || Boolean(loaAvailable);

    /* ---------------------------------------------------------------
     * Salida del flujo: confirma solo cuando hay algo que perder.
     * ------------------------------------------------------------- */
    const isProductCreated = active !== STEPS.PRODUCT;
    const hasDraft =
        `${names ?? ''}`.trim() !== '' ||
        (toAmount(values?.ProPrice) ?? 0) > 0 ||
        `${values?.ProDescription ?? ''}`.trim() !== '';

    const handleRequestExit = () => {
        if (isProductCreated || hasDraft) {
            setOpenAlertClose(true);
            return;
        }
        cancelAll();
    };

    const exitCopy = isProductCreated
        ? {
            title: '¿Terminar más tarde?',
            body: `«${names || 'Tu producto'}» ya está creado. Los adicionales, complementos y disponibilidad que no hayas guardado podrás configurarlos después editando el producto.`,
            confirm: 'Salir',
            cancel: 'Seguir configurando',
        }
        : {
            title: '¿Descartar este producto?',
            body: 'Aún no se ha creado. Si sales ahora perderás los datos que ingresaste.',
            confirm: 'Descartar',
            cancel: 'Seguir editando',
        };

    useEffect(() => {
        if (active === STEPS.COMPLEMENTS) {
            handleGetOneProduct({
                pId: pId ?? food,
            });
        }
    }, [active]);

    const components: Record<number, React.ReactNode> = {
        0: (
            <div className={styles.product_details}>
                <div className={styles.product_form}>
                    <FormProduct {...propsForm} fieldErrors={visibleDetailsErrors} />
                </div>

                <div className={styles.product_stock}>
                    <StockSettings
                        handleCheckStock={handleCheckStock}
                        onStockChange={handleChangeStock}
                        onValidityChange={setStockConfigValid}
                        stock={stock ?? 0}
                        manageStock={checkStock}
                        minStock={values.minStock ?? 0}
                        maxStock={values.maxStock ?? null}
                        onChange={(config) => {
                            handleChange({ target: { name: 'minStock', value: config.minStock } });
                            handleChange({ target: { name: 'maxStock', value: config.maxStock } });
                        }}
                    />
                </div>

                <div className={styles.product_extras}>
                    <section className={styles.extras_card}>
                        <CatalogGallery
                            ref={galleryRef}
                            key={productId ? `product-${productId}` : 'new-product'}
                            entityType="PRODUCT"
                            entityId={productId ? String(productId) : null}
                            itemName={names}
                            title="Imágenes del producto"
                            aspect={10 / 9}
                            onCoverChange={setCoverPreview}
                        />
                    </section>

                    <section className={styles.extras_card} aria-label="Códigos del producto">
                        <header className={styles.card_header}>
                            <Text size="md" weight="semibold">Códigos</Text>
                            <span className={styles.optional_badge}>Opcional</span>
                        </header>
                        <Text size="sm" color="gray-dark">
                            Si los dejas vacíos se generan automáticamente.
                        </Text>
                        <div className={styles.codes_grid}>
                            <InputHooks
                                tabIndex={6}
                                name="ProBarCode"
                                onChange={handleChange}
                                required={false}
                                title="Código de barras"
                                type="text"
                                value={values?.ProBarCode ?? ''}
                            />
                            <InputHooks
                                tabIndex={7}
                                name="pCode"
                                onChange={handleChange}
                                required={false}
                                title="SKU"
                                type="text"
                                value={values?.pCode ?? ''}
                            />
                        </div>
                        <Text size="sm" color="gray-dark">
                            Barras: EAN-13, EAN-8, UPC, CODE128 o CODE39 · SKU: p. ej. HAM-000123
                        </Text>
                        {Boolean(values?.ProBarCode) && (
                            <div className={styles.barcode_preview}>
                                <BarCodes value={`${values?.ProBarCode ?? ''}`} />
                            </div>
                        )}
                    </section>

                    <section className={styles.extras_card} aria-label="Tags del producto">
                        <header className={styles.card_header}>
                            <Icon
                                icon="IconTag"
                                size={18}
                                color={getGlobalStyle('--color-icons-black')}
                            />
                            <Text size="md" weight="semibold">Tag</Text>
                            <span className={styles.optional_badge}>Opcional</span>
                        </header>
                        <Text size="sm" color="gray-dark">
                            Crea uno con Enter o toca uno guardado para asignarlo.
                        </Text>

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
                    </section>
                </div>

                <aside className={styles.product_side}>
                    <div className={styles.product_preview}>
                        <MemoCardProductSimple
                            del={false}
                            edit={false}
                            onTargetClick={() => galleryRef.current?.openPicker()}
                            sum={checkStock}
                            handleDecrement={handleDecreaseStock}
                            handleIncrement={handleIncreaseStock}
                            ProQuantity={stock}
                            pId=""
                            tag={tags}
                            ProImage={coverPreview ?? '/images/dish-image-placeholder.png'}
                            pName={names}
                            ProPrice={values.ProPrice}
                            ProDescuento={values?.ProDescuento}
                            ProDescription={values.ProDescription}
                            ValueDelivery={values.ValueDelivery}
                        />
                    </div>

                </aside>
            </div>
        ),

        1: (
            <OptionalExtraProducts
                data={dataLines}
                dataListIds={dataListIds}
                editOneExtra={editOneExtra}
                editOneItem={(args) => {
                    editOneItem({ ...args, isCustomSubOpExPid: true });
                }}
                handleAdd={handleAdd}
                handleAddList={handleAddList}
                handleChangeItems={handleChangeItems}
                handleCheck={handleCheckDessert}
                handleRemoveList={handleRemoveList} // editOneItem
                loadingCreateSubDessert={loadingCreateSubDessert}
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
            <div className={styles.food_component}>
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

                <div className={styles.header_steps_sticky}>
                    <HeaderSteps active={active} steps={titleHeaders} />
                </div>

                <main className={styles.container_steps}>
                    {components[active] ?? null}
                </main>

                <footer className={styles.container_steps_actions}>
                    <div className={styles.actions_secondary}>
                        {pathname !== '/products' && (
                            <Button onClick={handleRequestExit}>
                                {isProductCreated ? 'Terminar luego' : 'Cancelar'}
                            </Button>
                        )}

                        {(active === STEPS.COMPLEMENTS || active === STEPS.AVAILABILITY) && (
                            <Button onClick={() => setActive((previous) => previous - 1)}>
                                Volver
                            </Button>
                        )}
                    </div>

                    <div className={styles.actions_primary}>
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

                        <StepActionButton
                            label={currentButton.label}
                            busyLabel={currentButton.busyLabel}
                            busy={isBusy}
                            disabled={!currentValidation.isValid}
                            final={active === STEPS.AVAILABILITY}
                            onClick={handleContinue}
                        />
                    </div>
                </footer>
            </div>
        </>
    );
};

export const FoodComponent = memo(FoodComponentMemo);
