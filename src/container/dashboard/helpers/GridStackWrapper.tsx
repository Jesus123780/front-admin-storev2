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
    Text,
    ToggleSwitch,
    Tooltip,
} from 'pkg-components';
import React, {
    FunctionComponent,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';

import { Context } from '@/context/Context';

import { useAccess } from '../../../context/AccessContext'
import { Loading } from '../components';
import { useComponents } from '../context';
import { AddComponentModal } from './AddComponentModal';
import { widgetInfo } from './dashboardCatalog';
import {
    arrangeLayout, DASHBOARD_COLS, DEFAULT_METRICS, findPlacement, type GridMetrics, type LayoutNode, layoutStats, sizeModel
} from './dashboardLayout';
import { measureWidgets, WIDGET_MARKER_ATTR } from './dashboardMeasure';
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
const GRID_MARGIN: [number, number] = [10, 28];
const GRID_PADDING: [number, number] = [0, 28];
const GRID_ROW_HEIGHT = 40;

/** Geometry the planner uses to convert measured px into grid cells. */
const GRID_METRICS: GridMetrics = {
    ...DEFAULT_METRICS,
    cols: DASHBOARD_COLS,
    rowPx: GRID_ROW_HEIGHT,
    marginX: GRID_MARGIN[0],
    marginY: GRID_MARGIN[1],
};

type WidgetComponent = React.ComponentType<Record<string, unknown>>;

/**
 * Wraps a widget in a `display: contents` marker so the planner can find and measure it
 * without changing its layout (no extra box, its height: 100% still resolves to the cell).
 */
const withWidgetMarker = (id: string, Widget: WidgetComponent): WidgetComponent => {
    const Marked: WidgetComponent = (props) => (
        <div {...{ [WIDGET_MARKER_ATTR]: id }} style={{ display: 'contents' }}>
            <Widget {...props} />
        </div>
    );
    Marked.displayName = `DashboardWidget(${id})`;
    return Marked;
};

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
    // Layout before the last automatic arrangement, to undo it while editing.
    const [previousLayout, setPreviousLayout] = useState<LayoutNode[] | null>(null);
    const gridRef = useRef<HTMLDivElement>(null);

    // Marked components keep a stable identity per (id, component): a new identity would remount the widget.
    const markerCache = useRef(new Map<string, { source: WidgetComponent; marked: WidgetComponent }>());
    const markedComponentMap = useMemo(() => {
        const next: Record<string, WidgetComponent> = {};
        for (const [id, source] of Object.entries(componentMap)) {
            const cached = markerCache.current.get(id);
            if (cached && cached.source === source) {
                next[id] = cached.marked;
                continue;
            }
            const marked = withWidgetMarker(id, source);
            markerCache.current.set(id, { source, marked });
            next[id] = marked;
        }
        return next;
    }, [componentMap]);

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
                setPreviousLayout(null);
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
                title: 'No se pudo agregar',
                description: result.reason || 'Ocurrió un error al agregar el componente',
                backgroundColor: 'error',
            });
            return null;
        }

        // The undo snapshot does not include the new widget.
        setPreviousLayout(null);
        sendNotification({
            title: 'Componente agregado',
            description: `"${widgetInfo(key).title}" se ubicó en el mejor espacio libre del dashboard`,
            backgroundColor: 'success',
        });
        return result.added as Partial<GridCoordinates> | undefined ?? null;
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

        // Optimistic UI: add to the local grid first. The planner picks its size and the best free spot.
        const placed = handleRegisterComponent(key, component);
        if (!placed) { return; }

        // Persist in the database so it survives a reload / refetch.
        // `coordinates.name` carries the component key, which is how the mapper
        // and the update/delete operations identify the component.
        try {
            const result = await createDashboardComponent({
                title: key,
                coordinates: {
                    // Persist the computed placement: a refetch must not move the widget to (0,0).
                    x: placed.x ?? 0,
                    y: placed.y ?? 0,
                    w: placed.w ?? 3,
                    h: placed.h ?? 4,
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
                return;
            }
            // The spec size is an estimate: once rendered, fit it to its real content.
            fitRenderedWidget(key);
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

        // Optimistic UI: quitar del estado local primero. El snapshot de deshacer ya no aplica.
        setPreviousLayout(null);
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

    const layoutSnapshot = useMemo<LayoutNode[]>(
        () => items.map((item) => ({
            id: item.id,
            key: item.componentKey ?? item.key,
            x: item.x ?? 0,
            y: item.y ?? 0,
            w: item.w ?? 3,
            h: item.h ?? 4,
            static: !!item.static,
        })),
        [items]
    );
    const stats = useMemo(() => layoutStats(layoutSnapshot), [layoutSnapshot]);

    // Latest values for callbacks that run after a delay (a closure would keep a stale layout).
    const latest = useRef({ items, layoutSnapshot });
    latest.current = { items, layoutSnapshot };
    // One pending fit per widget key: adding a second widget must not cancel the first one's fit.
    const fitTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
    useEffect(() => {
        const timers = fitTimers.current;
        return () => {
            timers.forEach((timer) => clearTimeout(timer));
            timers.clear();
        };
    }, []);

    /**
     * After a widget is added: waits until it is rendered (its module loads lazily), measures
     * its real height curve and moves it to the best free spot with the size its content needs.
     */
    const fitRenderedWidget = (key: string, attempt = 0) => {
        const pending = fitTimers.current.get(key);
        if (pending) { clearTimeout(pending); }
        fitTimers.current.set(key, setTimeout(() => {
            fitTimers.current.delete(key);
            const { items: currentItems, layoutSnapshot: snapshot } = latest.current;
            const target = [...currentItems].reverse().find((item) => (item.componentKey ?? item.key) === key);
            const marker = target
                ? gridRef.current?.querySelector(`[${WIDGET_MARKER_ATTR}="${CSS.escape(target.id)}"]`)
                : null;
            if (!target || !marker?.firstElementChild) {
                if (attempt < 20) { fitRenderedWidget(key, attempt + 1); }
                return;
            }
            const { measurements, metrics } = measureWidgets(gridRef.current, [target.id], GRID_METRICS);
            const measurement = measurements[target.id];
            if (!measurement) { return; }
            const model = sizeModel(key, measurement, target.w, metrics);
            const others = snapshot.filter((node) => node.id !== target.id);
            const spot = findPlacement(others, key, DASHBOARD_COLS, undefined, metrics, model);
            if (spot.x === target.x && spot.y === target.y && spot.w === target.w && spot.h === target.h) { return; }
            applyLayout([{ id: target.id, key, ...spot }]);
        }, attempt === 0 ? 900 : 300));
    };

    /**
     * Applies coordinates to the local grid and persists them in one update. A repeated id
     * (instances of one key after a refetch) is applied once: to its first component only.
     */
    const applyLayout = (nodes: LayoutNode[]) => {
        const byId = new Map<string, LayoutNode>();
        nodes.forEach((node) => { if (!byId.has(node.id)) { byId.set(node.id, node); } });
        setComponents((prev) => {
            const applied = new Set<string>();
            return prev.map((comp) => {
                const node = applied.has(comp.id) ? undefined : byId.get(comp.id);
                if (!node) { return comp; }
                applied.add(comp.id);
                const coords = { x: node.x, y: node.y, w: node.w, h: node.h };
                const componentKey = comp.componentKey ?? comp.key ?? comp.title ?? undefined;
                return { ...comp, ...coords, component: createComponentPayload(componentKey, coords, comp.id) };
            });
        });
        updateComponent([...byId.values()].map((node) => ({
            id: node.id,
            coordinates: { x: node.x, y: node.y, w: node.w, h: node.h },
        })));
    };

    const handleArrange = () => {
        if (layoutSnapshot.length === 0) { return; }
        setPreviousLayout(layoutSnapshot);
        // Real content sizes calibrate each widget: no box much larger or smaller than what it shows.
        const { measurements, metrics } = measureWidgets(
            gridRef.current,
            layoutSnapshot.map((node) => node.id),
            GRID_METRICS
        );
        applyLayout(arrangeLayout(layoutSnapshot, DASHBOARD_COLS, measurements, metrics));
        sendNotification({
            title: 'Dashboard organizado',
            description: 'Cada widget tomó su tamaño recomendado y el mejor espacio libre. Puedes deshacerlo.',
            backgroundColor: 'success',
        });
    };

    const handleUndoArrange = () => {
        if (!previousLayout) { return; }
        setPreviousLayout(null);
        // The snapshot is only valid for the same widgets: never restore over a newer layout.
        const idsOf = (layout: LayoutNode[]) => layout.map((node) => node.id).sort().join('\u0000');
        if (idsOf(previousLayout) !== idsOf(layoutSnapshot)) {
            sendNotification({
                title: 'No se pudo deshacer',
                description: 'Los widgets del dashboard cambiaron desde la última organización',
                backgroundColor: 'error',
            });
            return;
        }
        applyLayout(previousLayout);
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
                <Row justifyContent='flex-end' alignItems='center' gap='md'>
                    {editMode && (
                        <>
                            <Text size='sm' color='gray' aria-live='polite'>
                                {stats.widgets} widgets · {stats.usage}% del espacio aprovechado
                                {stats.overlaps > 0 ? ` · ${stats.overlaps} solapados` : ''}
                            </Text>
                            {previousLayout && (
                                <Button onClick={handleUndoArrange} border='gray' title='Deshacer organización'>
                                    Deshacer
                                </Button>
                            )}
                            <Tooltip portal position='bottom' text='Calcula el tamaño recomendado de cada widget y los acomoda sin huecos ni solapes, respetando el orden actual.'>
                                <Button onClick={handleArrange} border='gray' title='Organizar automáticamente' disabled={stats.widgets === 0}>
                                    Organizar automáticamente
                                </Button>
                            </Tooltip>
                        </>
                    )}
                    <Button
                        onClick={() => setShowAddModal(true)}
                        border='gray'
                        title='Agregar o quitar widgets'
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

            <div ref={gridRef}>
            <GridStack
                items={gridItems as GridItem[]}
                cols={DASHBOARD_COLS}
                radio={8}
                rowHeight={GRID_ROW_HEIGHT}
                margin={GRID_MARGIN}
                containerPadding={GRID_PADDING}
                componentMap={markedComponentMap as GridItem['component']}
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
            </div>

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
