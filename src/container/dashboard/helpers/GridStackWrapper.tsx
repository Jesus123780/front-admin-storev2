'use client';

import {
 useCreateDashboardComponent, useDeleteDashboardComponent, useUpdateDashboardComponent
} from 'npm-pkg-hook';
import {
    Button,
    collisionModeType,
    Divider,
    dragModeType,
    getGlobalStyle,
    type GridItem,
    GridStack,
    Icon,
    Row,
    ToggleSwitch,
} from 'pkg-components';
import React, {
    FunctionComponent,
    useContext,
    useEffect,
    useMemo,
    useState,
} from 'react';

import { Context } from '@/context/Context';

import { useAccess } from '../../../context/AccessContext'
import { Loading } from '../components';
import { useComponents } from '../context';
import { AddComponentModal } from './AddComponentModal';
import { widgetInfo } from './dashboardCatalog';
import { COMPONENT_MAP } from './widgetCatalog';

interface GridStackLayoutItem {
    i: string;
    x: number;
    y: number;
    w: number;
    h: number;
}

interface UpdatePayloadItem {
    id: string;
    coordinates: {
        x: number;
        y: number;
        w: number;
        h: number;
    };
}

type GridCoordinates = UpdatePayloadItem['coordinates'];

// Vertical gap leaves room for the widget titles shown above each card.
const GRID_MARGIN: [number, number] = [10, 24];
const GRID_PADDING: [number, number] = [0, 24];

interface ControlledGridProps {
    items: {
        id: string;
        key?: string;
        componentKey?: string;
        x?: number;
        y?: number;
        w?: number;
        h?: number;
        title?: string;
        static?: boolean;
        component?: Record<string, unknown>;
    }[];
    setComponents: React.Dispatch<React.SetStateAction<ControlledGridProps['items']>>;
    registerComponent: (
        key: string,
        component: React.ComponentType<Record<string, unknown>>
    ) => { success: boolean; reason?: string; added?: unknown };
    unregisterComponent: (key: string) => { success: boolean; reason?: string };
    removeComponentInstance: (instanceId: string) => { success: boolean; reason?: string };
    handleAddComponent: (
        componentKey?: string,
        opts?: {
            x?: number;
            y?: number;
            w?: number;
            h?: number;
            title?: string;
            moved?: boolean;
            static?: boolean;
        }
    ) => { success: boolean; reason?: string; added?: unknown };
    componentMap: Record<string, React.ComponentType<Record<string, unknown>>>;
}

const createComponentPayload = (
    key?: string,
    coords?: GridCoordinates,
    instanceId?: string
): Record<string, unknown> => {
    if (!key || !coords) {
        return {
            componentKey: key,
            instanceId,
            coordinates: coords,
        };
    }

    return {
        componentKey: key,
        instanceId,
        coordinates: coords,
        [key]: coords,
    };
};

const normalizeItem = (
    item: ControlledGridProps['items'][number]
): ControlledGridProps['items'][number] => {
    const fallbackCoords = {
        x: item.x ?? 0,
        y: item.y ?? 0,
        w: item.w ?? 3,
        h: item.h ?? 4,
    };

    const componentKey = item.componentKey ?? item.key ?? item.title ?? undefined;

    return {
        ...item,
        componentKey,
        component:
            item.component && Object.keys(item.component).length > 0
                ? item.component
                : createComponentPayload(componentKey, fallbackCoords, item.id),
    };
};

const ControlledGrid: FunctionComponent<ControlledGridProps> = ({
    items,
    setComponents,
    registerComponent,
    unregisterComponent,
    removeComponentInstance,
    handleAddComponent,
    componentMap,
}) => {
    const [skipUpdate, setSkipUpdate] = useState(false);
    const { updateComponent } = useUpdateDashboardComponent();
    const [deleteDashboardComponent] = useDeleteDashboardComponent() as [
        (id: string) => Promise<{ success?: boolean; message?: string; id?: string } | undefined>,
        { loading?: boolean; error?: unknown }
    ];
    const [createDashboardComponent] = useCreateDashboardComponent() as [
        (input: {
            idStore?: string;
            title?: string;
            coordinates: Record<string, unknown>;
        }) => Promise<{ success?: boolean; message?: string; data?: unknown } | undefined>,
        { loading?: boolean; error?: unknown }
    ];
    const { sendNotification } = useContext(Context);
    const [editMode, setEditMode] = useState(false);
    // RBAC: layout changes are persisted with dashboard:update.
    const { canOperation } = useAccess();
    const canEditDashboard = canOperation('updateDashboardComponent');
    const [showAddModal, setShowAddModal] = useState(false);

    const [localLayout, setLocalLayout] = useState(
        items.map((item) => {
            const normalized = normalizeItem(item);

            return {
                id: normalized.id,
                key: normalized.key,
                componentKey: normalized.componentKey,
                x: normalized.x ?? 0,
                y: normalized.y ?? 0,
                w: normalized.w ?? 3,
                h: normalized.h ?? 4,
                title: normalized.title ?? '',
                static: !!normalized.static,
                component: normalized.component ?? {},
            };
        })
    );

    useEffect(() => {
        setLocalLayout(
            items.map((item) => {
                const normalized = normalizeItem(item);

                return {
                    id: normalized.id,
                    key: normalized.key,
                    componentKey: normalized.componentKey,
                    x: normalized.x ?? 0,
                    y: normalized.y ?? 0,
                    w: normalized.w ?? 3,
                    h: normalized.h ?? 4,
                    title: normalized.title ?? '',
                    static: !!normalized.static,
                    component: normalized.component ?? {},
                };
            })
        );
    }, [items]);

    const handleLayoutChange = (newLayout: GridStackLayoutItem[]): void => {
        if (!editMode || skipUpdate) {
            setLocalLayout((previous) => {
                let changed = false;
                const mapped = previous.map((item) => {
                    const found = newLayout.find((node) => node.i === item.id);
                    if (!found || (item.x === found.x && item.y === found.y && item.w === found.w && item.h === found.h)) {
                        return item;
                    }
                    changed = true;

                    const coords = { x: found.x, y: found.y, w: found.w, h: found.h };
                    const componentKey = item.componentKey ?? item.key ?? item.title;
                    return {
                        ...item,
                        ...coords,
                        component: createComponentPayload(componentKey, coords, item.id),
                    };
                });
                return changed ? mapped : previous;
            });
            return;
        }

        setComponents((prev) =>
            prev.map((comp) => {
                const found = newLayout.find((l) => l.i === comp.id);
                if (!found) { return comp; }

                const coords = {
                    x: found.x,
                    y: found.y,
                    w: found.w,
                    h: found.h,
                };

                const componentKey = comp.componentKey ?? comp.key ?? comp.title ?? undefined;

                return {
                    ...comp,
                    x: found.x,
                    y: found.y,
                    w: found.w,
                    h: found.h,
                    component: createComponentPayload(componentKey, coords, comp.id),
                };
            })
        );

        const hasChanged = newLayout.some((node) => {
            const prevComp = items.find((c) => c.id === node.i);
            return (
                prevComp &&
                (
                    prevComp.x !== node.x ||
                    prevComp.y !== node.y ||
                    prevComp.w !== node.w ||
                    prevComp.h !== node.h
                )
            );
        });

        if (hasChanged) {
            const payload: UpdatePayloadItem[] = newLayout.map((node) => ({
                id: node.i,
                coordinates: { x: node.x, y: node.y, w: node.w, h: node.h },
            }));

            updateComponent(payload);
        }
    };

    const handleEditMode = () => {
        setEditMode((prev) => {
            const newMode = !prev;
            if (!newMode) {
                sendNotification({
                    title: 'Changes saved',
                    description: 'Your dashboard changes were saved successfully',
                    backgroundColor: 'success',
                });
            }
            return newMode;
        });
    };

    const handleBreakpointChange = () => {
        setSkipUpdate(true);
        setTimeout(() => setSkipUpdate(false), 0);
    };

    const handleRegisterComponent = (
        key: string,
        component: React.ComponentType<Record<string, unknown>>
    ) => {
        const alreadyRegistered = !!componentMap[key];

        const result = alreadyRegistered
            ? handleAddComponent(key, { title: key })
            : registerComponent(key, component);

        if (!result.success) {
            sendNotification({
                title: 'Error registering component',
                description: result.reason || 'An unknown error occurred while registering the component',
                backgroundColor: 'error',
            });
            return;
        }

        sendNotification({
            title: 'Component added',
            description: `${key} was added to the dashboard`,
            backgroundColor: 'success',
        });
    };

    const handleAddFromCatalog = async (key: string) => {
        const component = componentMap[key] ?? COMPONENT_MAP[key];
        if (!component) {
            sendNotification({
                title: 'Componente no disponible',
                description: `No se encontró el componente "${key}"`,
                backgroundColor: 'error',
            });
            return;
        }

        // Optimistic UI: add to the local grid first.
        handleRegisterComponent(key, component);

        // Persist in the database so it survives a reload / refetch.
        // `coordinates.name` carries the component key, which is how the mapper
        // and the update/delete operations identify the component.
        try {
            const result = await createDashboardComponent({
                title: key,
                coordinates: {
                    x: 0,
                    y: 0,
                    w: 3,
                    h: 4,
                    name: key,
                    id: key,
                    title: key,
                    moved: false,
                    static: false,
                },
            });
            if (result && result.success === false) {
                sendNotification({
                    title: 'No se pudo guardar',
                    description: result.message || 'El componente no se guardó en la base de datos',
                    backgroundColor: 'error',
                });
            }
        } catch (error) {
            sendNotification({
                title: 'Error al guardar',
                description: error instanceof Error ? error.message : 'Ocurrió un error al guardar el componente',
                backgroundColor: 'error',
            });
        }
    };

    const removeComponent = async (key: string) => {
        const target = [...items].reverse().find(
            (comp) => comp.id === key || comp.key === key || comp.componentKey === key
        );

        if (!target) {
            sendNotification({
                title: 'Component not found',
                description: `No component instance found for "${key}"`,
                backgroundColor: 'error',
            });
            return;
        }

        // Optimistic UI: quitar del estado local primero.
        setComponents((prev) => prev.filter((comp) => comp.id !== target.id));
        removeComponentInstance(target.id);

        if (!COMPONENT_MAP[key]) {
            unregisterComponent(key);
        }

        // Persistir el borrado en la base de datos.
        try {
            const result = await deleteDashboardComponent(target.id);
            if (result && result.success === false) {
                sendNotification({
                    title: 'No se pudo eliminar',
                    description: result.message || 'El componente no se eliminó de la base de datos',
                    backgroundColor: 'error',
                });
                return;
            }
            sendNotification({
                title: 'Componente eliminado',
                description: `"${target.componentKey ?? target.key ?? key}" se eliminó del dashboard`,
                backgroundColor: 'success',
            });
        } catch (error) {
            sendNotification({
                title: 'Error al eliminar',
                description: error instanceof Error ? error.message : 'Ocurrió un error al eliminar el componente',
                backgroundColor: 'error',
            });
        }
    };

    const gridItems = useMemo(
        () =>
            localLayout.map((item) => {
                const normalized = normalizeItem(item);

                const widgetKey = normalized.componentKey ?? normalized.key ?? normalized.title ?? '';

                return {
                    ...normalized,
                    // Readable name for the grid's title bar (keys are technical ids).
                    title: widgetKey ? widgetInfo(widgetKey).title : normalized.title,
                    component:
                        normalized.component && Object.keys(normalized.component).length > 0
                            ? normalized.component
                            : createComponentPayload(
                                normalized.componentKey ?? normalized.key ?? normalized.title ?? undefined,
                                {
                                    x: normalized.x ?? 0,
                                    y: normalized.y ?? 0,
                                    w: normalized.w ?? 3,
                                    h: normalized.h ?? 4,
                                },
                                normalized.id
                            ),
                };
            }),
        [localLayout]
    );


    return (
        <div style={{ width: '100%', marginRight: '10px' }}>
            <Divider marginTop={getGlobalStyle('--spacing-2xl')} />

            {canEditDashboard && <Row justifyContent='space-between' alignItems='center' gap='lg'>
                <ToggleSwitch
                    checked={editMode}
                    id='edit_mode'
                    label='Editar dashboard'
                    onChange={handleEditMode}
                    successColor='green'
                    style={{ width: 'max-content', alignItems: 'center', whiteSpace: 'nowrap' }}
                    size='small'
                />
                <Row justifyContent='flex-end'>
                    <Button
                        onClick={() => setShowAddModal(true)}
                        border='gray'
                    >
                        <Icon icon='IconGrid' size={20} />
                    </Button>

                </Row>

            </Row>}

            <AddComponentModal
                show={showAddModal}
                onHide={() => setShowAddModal(false)}
                componentMap={COMPONENT_MAP}
                activeKeys={items.map((comp) => comp.componentKey ?? comp.key ?? comp.title ?? '')}
                onAdd={handleAddFromCatalog}
                onRemove={(key) => { void removeComponent(key); }}
            />

            <Divider marginTop={getGlobalStyle('--spacing-2xl')} />

            <GridStack
                items={gridItems as GridItem[]}
                cols={15}
                radio={8}
                rowHeight={40}
                margin={GRID_MARGIN}
                containerPadding={GRID_PADDING}
                componentMap={componentMap as GridItem['component']}
                onLayoutChange={handleLayoutChange}
                snapEnabled
                snapThreshold={8}
                dragMode={dragModeType.overlay}
                collisionMode={collisionModeType.push}
                dragThrottleMs={0}
                allowOverlapDuringDrag={false}
                preventCollision
                animateOnDrop
                isDraggable={editMode}
                isResizable={editMode}
                animation={{
                    duration: 300,
                    easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
                }}
                sticky={true}
                enableRollOnPush={true}
                rollAngleMax={10}
                rollDuration={180}
                rollStagger={12}
                showGrid={editMode}
                removable={editMode}
                showTitles
                removeZoneLabel='Suelta aquí para eliminar el widget'
                onRemove={(item: GridItem) => { void removeComponent(item.i); }}
            />

            <div style={{ display: 'none' }}>
                <button onClick={handleBreakpointChange}>simulateBreakpointChange</button>
            </div>
        </div>
    );
};

export const GridStackWrapper: FunctionComponent = () => {
    const {
        components: items,
        setComponents,
        registerComponent,
        unregisterComponent,
        removeComponentInstance,
        handleAddComponent,
        componentMap,
        loading,
    } = useComponents();

    const normalizedItems: ControlledGridProps['items'] = useMemo(
        () =>
            items.map((item, index) => {
                const safeId = item.id ?? `component-${index}`;
                return {
                    ...item,
                    id: safeId,
                    componentKey: item.componentKey ?? item.key ?? item.title ?? undefined,
                    component:
                        item.component && Object.keys(item.component).length > 0
                            ? item.component
                            : createComponentPayload(
                                item.componentKey ?? item.key ?? item.title ?? undefined,
                                {
                                    x: item.x ?? 0,
                                    y: item.y ?? 0,
                                    w: item.w ?? 3,
                                    h: item.h ?? 4,
                                },
                                safeId
                            ),
                };
            }),
        [items]
    );


    if (loading) {
        return <Loading />;
    }

    return (
        <div
            style={{
                maxWidth: getGlobalStyle('--width-max-desktop'),
                margin: 'auto',
                display: 'flex',
            }}
        >
            <ControlledGrid
                items={normalizedItems}
                setComponents={setComponents as React.Dispatch<
                    React.SetStateAction<ControlledGridProps['items']>
                >}
                registerComponent={registerComponent}
                unregisterComponent={unregisterComponent}
                removeComponentInstance={removeComponentInstance}
                handleAddComponent={handleAddComponent as ControlledGridProps['handleAddComponent']}
                componentMap={componentMap}
            />
        </div>
    );
};
