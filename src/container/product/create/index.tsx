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
} from 'npm-pkg-hook';
import {
    AwesomeModal,
    BarCodes,
    Button,
    Checkbox,
    Column,
    DaySelector,
    Divider,
    getGlobalStyle,
    HeaderSteps,
    Icon,
    ImageProductEdit,
    InputTags,
    Loading,
    MemoCardProductSimple,
    OptionalExtraProducts,
    Row,
    Tag,
    Text,
} from 'pkg-components';
import InputHooks from 'pkg-components/stories/molecules/Inputs/InputHooks/InputHooks';
import { MODAL_SIZES } from 'pkg-components/stories/organisms/AwesomeModal/constanst';
import React, {
 memo, useContext, useEffect, useState
} from 'react';

import { Context } from '../../../context/Context';
import { Categories } from '../../categories';
import { ExtrasProductsItems } from '../extras/ExtrasProductsItems';
import { FormProduct } from './Form';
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
    data,
    dataCategoriesProducts,
    dataFree,
    errors,
    image,
    loading,
    names,
    pId,
    propsImageEdit,
    search,
    showMore,
    state: grid,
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
    fetchMore,
    handleChange,
    handleChangeFilter,
    handleCheck,
    handleCheckFreeShipping,
    handleCheckStock,
    handleClick,
    handleDecreaseStock = () => { },
    handleDelete,
    handleIncreaseStock = () => { },
    handleChangeStock,
    handleRegister,
    onClickClear,
    setActive,
    setCheck: setCheckAvailableDays,
    setErrors,
    setName,
    setShowComponentModal,
    setShowMore,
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
    const { idStore } = dataStore ?? {};

    const food = getQuery('food');

    const [showCategoryModal, setShowCategoryModal] = useState(false);
    const [openAlertClose, setOpenAlertClose] = useState(false);
    const [openModalDessert, setOpenModalDessert] = useState(true);

    const [dayConfigs, setDayConfigs] = useState<Record<number, DayConfig>>({});
    const [stockConfigValid, setStockConfigValid] = useState(true);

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
        loading: loaAvailable,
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
        isCompleteRequired,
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

    const { preview, inputRef, onFileChange, validTypes } = propsImageEdit ?? {};

    const handleOpenModalDessert = () => {
        setOpenModalDessert((previous) => !previous);
    };

    const handleOpenCloseAlert = () => {
        setOpenAlertClose((previous) => !previous);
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

    const propsListProducts = {
        onClickClear,
        data,
        dataFree,
        filter: true,
        organice: true,
        handleChangeFilter,
        grid,
        search,
        showMore,
        fetchMore,
        loading,
        setShowMore,
        pState: 1,
        handleDelete,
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

    /**
     * Loads the product associated with the current workflow.
     */
    const handlerCreateDessert = async () => {
        if (!pId || !food) {
            setShowComponentModal(false);
            handleClick(false);

            return sendNotification({
                description: 'Lo sentimos, no encontramos tu producto.',
                title: 'Error',
                backgroundColor: 'error',
            });
        }

        setActive((previous) => previous + 1);
        setOpenModalDessert(true);

        return handleGetOneProduct({
            pId: pId ?? food,
        });
    };

    /** Creates the input expected by the availability mutation. */
    const createFormInput = () => {
        const productId = pId || food;

        return selectedDays.map((day: number) => ({
            idStore,
            pId: productId,
            dayAvailable: day,
            startDate: dayConfigs[day]?.startTime,
            endDate: dayConfigs[day]?.endTime,
        }));
    };

    /** Sends the availability mutation and handles its response. */
    const handleRegisterAvailableProduct = async (
        input: ReturnType<typeof createFormInput>,
    ): Promise<void> => {
        // El producto debe existir antes de registrar su disponibilidad.
        // Sin un pId válido la mutación falla con un error de llave foránea.
        const productId = pId || food;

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

    /** Processes the current workflow step. */
    const handlerSteps = async (): Promise<void> => {
        if (active === STEPS.PRODUCT) {
            const response = await handleRegister();
            const result = response?.data?.updateProductFoods;

            if (result?.success) {
                sendNotification({
                    backgroundColor: 'success',
                    title: 'Éxito',
                    description: result.message,
                });

                const productId = result?.data?.pId;

                if (productId) {
                    handleQuery('food', productId);
                }

                setActive(STEPS.DESSERTS);
                return;
            }

            result?.errors?.forEach((error) => {
                sendNotification({
                    backgroundColor: 'error',
                    title: 'Error',
                    description:
                        error.messag ?? 'No fue posible guardar los datos del producto.',
                });
            });

            return;
        }

        if (active === STEPS.DESSERTS) {
            if (!isCompleteRequired) {
                sendNotification({
                    backgroundColor: 'warning',
                    title: 'Alerta',
                    description: 'Completa los campos requeridos.',
                });

                return;
            }

            if (food) {
                setActive(STEPS.COMPLEMENTS);
            }

            return;
        }

        if (active === STEPS.COMPLEMENTS) {
            setActive(STEPS.AVAILABILITY);
            return;
        }

        if (active === STEPS.AVAILABILITY) {
            if (!check.availability && !check.noAvailability) {
                sendNotification({
                    backgroundColor: 'warning',
                    title: 'Alerta',
                    description:
                        'Selecciona cómo estará disponible el producto para continuar.',
                });

                return;
            }

            if (check.noAvailability && selectedDays.length === 0) {
                sendNotification({
                    backgroundColor: 'warning',
                    title: 'Alerta',
                    description:
                        'Selecciona al menos un día para configurar la disponibilidad.',
                });

                return;
            }

            // Siempre disponible = sin registros de horarios específicos.
            // Horarios específicos = enviar únicamente los días configurados.
            const input = check.noAvailability ? createFormInput() : [];

            await handleRegisterAvailableProduct(input);
        }
    };

    const handleContinue = async (): Promise<void> => {
        await handlerSteps();
    };

    const valuesObj = filterKeyObject(
        {
            ...values,
            names,
        },
        ['ProWeight', 'carProId', 'ProHeight'],
        false,
    );

    const { error } = productSchema.validate(valuesObj);

    const disabled = {
        0: error,
        1: !isCompleteRequired,
        2: false,
        3:
            !check?.availability &&
            (!check?.noAvailability || selectedDays.length === 0),
    };

    interface StepButtonConfig {
        label: string;
        iconName: string;
    }

    const buttonConfig: Record<number, StepButtonConfig> = {
        [STEPS.PRODUCT]: {
            label: 'Crear producto',
            iconName: 'IconBox',
        },
        [STEPS.DESSERTS]: {
            label: 'Continuar',
            iconName: 'IconArrowRight',
        },
        [STEPS.COMPLEMENTS]: {
            label: 'Continuar',
            iconName: 'IconArrowRight',
        },
        [STEPS.AVAILABILITY]: {
            label: 'Selecciona disponibilidad',
            iconName: 'IconCalendar',
        },
    };

    const asSaveAvailableProduct =
        active === STEPS.AVAILABILITY &&
        (Boolean(check?.availability) ||
            (Boolean(check?.noAvailability) && selectedDays.length > 0));

    const currentButtonConfig: StepButtonConfig =
        active === STEPS.AVAILABILITY && asSaveAvailableProduct
            ? {
                label: 'Guardar',
                iconName: 'IconSuccess',
            }
            : (buttonConfig[active] ?? {
                label: 'Continuar',
                iconName: 'IconArrowRight',
            });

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
                    <FormProduct {...propsForm} />
                </div>

                <div className={styles.product_stock}>
                    <StockSettings
                        handleCheckStock={handleCheckStock}
                        onStockChange={handleChangeStock}
                        stock={stock ?? 0}
                        manageStock={checkStock}
                        minStock={values.minStock ?? 0}
                        maxStock={values.maxStock ?? null}
                        onChange={(config) => {
                            handleChange({
                                target: {
                                    name: 'minStock',
                                    value: config.minStock,
                                },
                            });
                            handleChange({
                                target: {
                                    name: 'maxStock',
                                    value: config.maxStock,
                                },
                            });
                            // Actualiza el estado del formulario
                            // config: { manageStock, minStock, maxStock }
                        }}
                    />

                </div>

                <div className={styles.product_extras}>
                    <section className={styles.extras_card}>
                        <ImageProductEdit {...propsImageEdit} compact />
                    </section>

                    <section className={styles.extras_card} aria-label="Códigos del producto">
                        <Row className={styles.tags_header}>
                            <Text
                                size="md"
                                styles={{
                                    color: getGlobalStyle('--color-text-black'),
                                    fontWeight: getGlobalStyle('--font-weight-semibold'),
                                }}
                            >
                                Códigos
                            </Text>
                            <span className={styles.optional_badge}>Opcional</span>
                        </Row>
                        <Text
                            size="sm"
                            styles={{ color: getGlobalStyle('--color-text-gray-dark-light') }}
                        >
                            Si los dejas vacíos, el sistema los genera automáticamente.
                        </Text>
                        <InputHooks
                            tabIndex={6}
                            info="EAN-13, EAN-8, UPC, CODE128 o CODE39. El formato se detecta automáticamente."
                            name="ProBarCode"
                            onChange={handleChange}
                            required={false}
                            title="Código de barras"
                            type="text"
                            value={values?.ProBarCode ?? ''}
                        />
                        {Boolean(values?.ProBarCode) && (
                            <BarCodes value={`${values?.ProBarCode ?? ''}`} />
                        )}
                        <InputHooks
                            tabIndex={7}
                            info="Código interno. Vacío = categoría + consecutivo, p. ej. HAM-000123."
                            name="pCode"
                            onChange={handleChange}
                            required={false}
                            title="SKU"
                            type="text"
                            value={values?.pCode ?? ''}
                        />
                    </section>

                <div className={styles.product_tags}>
                    <Row className={styles.tags_header}>
                        <Icon
                            icon="IconTag"
                            size={24}
                            color={getGlobalStyle('--color-icons-black')}
                        />

                        <Text
                            size="2xl"
                            styles={{
                                color: getGlobalStyle('--color-text-black'),
                                fontWeight: getGlobalStyle('--font-weight-bold'),
                            }}
                        >
                            Tags
                        </Text>
                        <span className={styles.optional_badge}>Opcional</span>
                    </Row>

                    <Text
                        size="sm"
                        styles={{ color: getGlobalStyle('--color-text-gray-dark-light') }}
                    >
                        Los tags ayudan a tus clientes a encontrar este producto más rápido.
                    </Text>

                    <div className={styles.tags_section}>
                        <Text
                            size="md"
                            styles={{
                                color: getGlobalStyle('--color-text-black'),
                                fontWeight: getGlobalStyle('--font-weight-semibold'),
                            }}
                        >
                            1. Escribe un tag y presiona Enter o +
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

                        <Text
                            size="sm"
                            styles={{ color: getGlobalStyle('--color-text-gray-dark-light') }}
                        >
                            {
                                'Al presionar Enter o + se guardan automáticamente. Ejemplos: oferta, nuevo, vegano.'
                            }
                        </Text>
                    </div>

                    {Array.isArray(dataTags) && dataTags.length > 0 && (
                        <div className={styles.tags_section}>
                            <Text
                                size="md"
                                styles={{
                                    color: getGlobalStyle('--color-text-black'),
                                    fontWeight: getGlobalStyle('--font-weight-semibold'),
                                }}
                            >
                                2. Reutiliza un tag guardado
                            </Text>

                            <Text
                                size="sm"
                                styles={{
                                    color: getGlobalStyle('--color-text-gray-dark-light'),
                                }}
                            >
                                Toca un tag para seleccionarlo. Usa la X para eliminarlo
                                definitivamente.
                            </Text>

                            <Row className={styles.tags_list}>
                                {dataTags.map((tag) => {
                                    const isSelected = tags?.id === tag.id;

                                    return (
                                        <div
                                            key={tag.id}
                                            className={`${styles.contain_tag_list} ${isSelected ? styles.tag_selected : ''}`}
                                        >
                                            <Button
                                                onClick={() => handleAddTag(tag.id, tag.tag)}
                                                border="none"
                                                borderRadius="0"
                                                padding="0"
                                                title={
                                                    isSelected ? 'Quitar selección' : 'Seleccionar tag'
                                                }
                                            >
                                                <Tag label={tag.tag}>
                                                    <Icon
                                                        icon={isSelected ? 'IconSuccess' : 'IconTag'}
                                                        size={16}
                                                        color={getGlobalStyle('--color-icons-white')}
                                                    />
                                                </Tag>
                                            </Button>

                                            <Button
                                                onClick={() => handleRemoveTag(tag)}
                                                border="none"
                                                styles={{
                                                    backgroundColor: getGlobalStyle(
                                                        '--color-primary-pink-light',
                                                    ),
                                                    opacity: getGlobalStyle('--opacity-75'),
                                                }}
                                                borderRadius={getGlobalStyle('--border-radius-2xs')}
                                                padding="0"
                                                title="Eliminar tag"
                                            >
                                                <Icon
                                                    color={getGlobalStyle('--color-icons-primary')}
                                                    icon="IconCancel"
                                                    size={16}
                                                />
                                            </Button>
                                        </div>
                                    );
                                })}
                            </Row>
                        </div>
                    )}

                    {Boolean(tags?.tag) && (
                        <div className={styles.tag_selected_box}>
                            <Text
                                size="sm"
                                styles={{
                                    color: getGlobalStyle('--color-text-gray-dark-light'),
                                }}
                            >
                                Tag seleccionado
                            </Text>

                            <Tag label={tags.tag} backgroundColor="green">
                                <Icon
                                    icon="IconSuccess"
                                    size={16}
                                    color={getGlobalStyle('--color-icons-white')}
                                />
                            </Tag>
                        </div>
                    )}
                </div>

                </div>

                <div className={styles.product_preview}>
                    <MemoCardProductSimple
                        del={false}
                        edit={false}
                        onTargetClick={() => inputRef?.current?.click()}
                        onFileInputChange={onFileChange}
                        fileInputRef={inputRef}
                        accept={validTypes}
                        sum={checkStock}
                        handleDecrement={handleDecreaseStock}
                        handleIncrement={handleIncreaseStock}
                        ProQuantity={stock}
                        pId=""
                        tag={tags}
                        ProImage={preview ?? '/images/dish-image-placeholder.png'}
                        pName={names}
                        ProPrice={values.ProPrice}
                        ProDescuento={values?.ProDescuento}
                        ProDescription={values.ProDescription}
                        ValueDelivery={values.ValueDelivery}
                    />
                </div>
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
            {loaAvailable && <Loading />}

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
                    customHeight="200px"
                    footer={true}
                    header={false}
                    onCancel={() => { }}
                    onConfirm={cancelAll}
                    onHide={handleOpenCloseAlert}
                    padding="20px"
                    question={false}
                    show={openAlertClose}
                    size={MODAL_SIZES.small}
                    zIndex={getGlobalStyle('--z-index-high')}
                >
                    <Text size="3xl" weight="extrabold">
                        Es posible que el producto no contenga todos los elementos
                        necesarios.
                    </Text>

                    <Divider marginTop={getGlobalStyle('--spacing-2xl')} />
                </AwesomeModal>

                <div className={styles.header_steps_sticky}>
                    <HeaderSteps active={active} steps={titleHeaders} />
                </div>

                <main className={styles.container_steps}>
                    {components[active] ?? null}
                </main>

                <footer className={styles.container_steps_actions}>
                    {active !== STEPS.DESSERTS && active !== STEPS.PRODUCT && (
                        <Button
                            onClick={() => {
                                setActive((previous) => Math.max(STEPS.PRODUCT, previous - 1));
                            }}
                        >
                            Volver
                        </Button>
                    )}

                    {pathname !== '/products' ? (
                        <Button
                            onClick={
                                active === STEPS.DESSERTS ? handleOpenCloseAlert : cancelAll
                            }
                        >
                            {active === STEPS.DESSERTS ? 'Cerrar' : 'Cancelar'}
                        </Button>
                    ) : (
                        <div className={styles.actions_spacer} />
                    )}

                    <Button
                        disabled={Boolean(disabled[active])}
                        loading={loading}
                        onClick={handleContinue}
                        primary
                        size="medium"
                        iconName={currentButtonConfig.iconName}
                        iconPosition="right"
                    >
                        {currentButtonConfig.label}
                    </Button>
                </footer>
            </div>
        </>
    );
};

export const FoodComponent = memo(FoodComponentMemo);
