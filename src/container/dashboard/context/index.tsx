import { useDashboardComponents } from 'npm-pkg-hook';
import type {
  ComponentType,
  Dispatch,
  FC,
  ReactNode,
  SetStateAction,
} from 'react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
 DASHBOARD_COLS, findPlacement, type LayoutNode
} from '../helpers/dashboardLayout';
import { COMPONENT_MAP } from '../helpers/widgetCatalog';
import type { DashboardComponent } from './types';

interface ComponentOptions {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  title?: string;
  moved?: boolean;
  static?: boolean;
}

interface GridCoordinates {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GridComponent {
  id: string;
  key?: string;
  componentKey?: string;
  title: string;
  moved: boolean;
  static: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  component?: Record<string, unknown>;
}

type ComponentMap = Record<string, ComponentType<Record<string, unknown>>>;

type ComponentsContextValue = {
  components: GridComponent[];
  loading: boolean;
  /** The widget list could not be read (offline or server error): it is unknown, not empty. */
  failed: boolean;
  retry: () => unknown;
  setComponents: Dispatch<SetStateAction<GridComponent[]>>;
  handleAddComponent: (
    componentKey?: string,
    opts?: Partial<ComponentOptions>
  ) => { success: boolean; reason?: string; added?: GridComponent; };
  registerComponent: (
    key: string,
    component: ComponentType<Record<string, unknown>>,
    opts?: Partial<ComponentOptions>
  ) => { success: boolean; reason?: string; added?: GridComponent; };
  unregisterComponent: (key: string) => { success: boolean; reason?: string; };
  removeComponentInstance: (instanceId: string) => { success: boolean; reason?: string; };
  componentMap: ComponentMap;
  isBuiltInComponent: (key: string) => boolean;
};

const DEFAULT: ComponentsContextValue = {
  components: [],
  loading: false,
  failed: false,
  retry: () => { },
  setComponents: () => { },
  handleAddComponent: () => ({ success: false, reason: 'not initialized' }),
  registerComponent: () => ({ success: false, reason: 'not initialized' }),
  unregisterComponent: () => ({ success: false, reason: 'not initialized' }),
  removeComponentInstance: () => ({ success: false, reason: 'not initialized' }),
  componentMap: {},
  isBuiltInComponent: () => false,
};

const ComponentsContext = createContext<ComponentsContextValue>(DEFAULT);

export const useComponents = () => useContext(ComponentsContext);

const DEFAULT_NODE_WIDTH = 3;

const DEFAULT_NODE_HEIGHT = 4;

const makeId = () =>
  `comp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

const toFiniteNumber = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const buildComponentPayload = (
  componentKey: string | undefined,
  coords: GridCoordinates,
  instanceId?: string
): Record<string, unknown> => {
  return {
    componentKey,
    instanceId,
    coordinates: coords,
    ...(componentKey ? { [componentKey]: coords } : {}),
  };
};

const buildLayoutSnapshot = (components: GridComponent[]): LayoutNode[] =>
  components.map((c) => ({
    id: c.id,
    key: c.componentKey ?? c.key,
    x: toFiniteNumber(c.x, 0),
    y: toFiniteNumber(c.y, 0),
    w: c.w,
    h: c.h,
    static: c.static,
  }));

/**
 * Where a new widget goes: the explicit coordinates when the caller gives all of them,
 * otherwise the planner picks its preferred size and the best free spot of the layout.
 */
const placeWidget = (
  id: string,
  componentKey: string | undefined,
  components: GridComponent[],
  opts?: Partial<ComponentOptions>
) => {
  const explicit = [opts?.x, opts?.y, opts?.w, opts?.h].every(
    (value) => typeof value === 'number' && Number.isFinite(value)
  );
  const spot = explicit
    ? { x: opts?.x as number, y: opts?.y as number, w: opts?.w as number, h: opts?.h as number }
    : findPlacement(buildLayoutSnapshot(components), componentKey, DASHBOARD_COLS, { w: opts?.w, h: opts?.h });
  return { i: id, ...spot, static: opts?.static ?? false };
};

const buildGridComponentFromPlacement = ({
  id,
  key,
  title,
  moved,
  staticValue,
  placedNode,
  fallbackW,
  fallbackH,
}: {
  id: string;
  key?: string;
  title: string;
  moved: boolean;
  staticValue: boolean;
  placedNode?: {
    i: string;
    x: number;
    y: number;
    w: number;
    h: number;
    static?: boolean;
  };
  fallbackW: number;
  fallbackH: number;
}): GridComponent => {
  const coords: GridCoordinates = placedNode
    ? {
      x: placedNode.x,
      y: placedNode.y,
      w: placedNode.w,
      h: placedNode.h,
    }
    : {
      x: 0,
      y: Infinity,
      w: fallbackW,
      h: fallbackH,
    };
  return {
    id: placedNode?.i ?? id,
    key,
    componentKey: key,
    title,
    moved,
    static: placedNode?.static ?? staticValue,
    x: coords.x,
    y: coords.y,
    w: coords.w,
    h: coords.h,
    component: buildComponentPayload(key, coords, placedNode?.i ?? id),
  };
};

const mapDashboardComponent = (component: DashboardComponent): GridComponent => {
  const rawCoordinates = (component.coordinates ?? {}) as Record<string, unknown>;
  // The component key must match a key in COMPONENT_MAP (e.g. "Goal", "DishStore").
  // In the DB seed that value lives in `coordinates.name` (and `coordinates.id`),
  // NOT in `title` (which is the localized label like "Meta del día").
  const componentKey =
    (rawCoordinates.componentKey as string | undefined)
    ?? (component.coordinates?.name as string | undefined)
    ?? (component.coordinates?.id as string | undefined)
    ?? undefined;
  // Instance identifier the backend recognizes: `update`/`delete` match by `name`,
  // which in the seed equals `coordinates.name` / `coordinates.id`.
  const instanceId =
    (component.coordinates?.name as string | undefined)
    ?? (component.coordinates?.id as string | undefined)
    ?? component.id;
  const coords: GridCoordinates = {
    x: component.coordinates?.x ?? 0,
    y: component.coordinates?.y ?? 0,
    w: component.coordinates?.w ?? DEFAULT_NODE_WIDTH,
    h: component.coordinates?.h ?? DEFAULT_NODE_HEIGHT,
  };
  return {
    id: instanceId,
    key: componentKey,
    componentKey,
    title: component.coordinates?.title ?? '',
    moved: component.coordinates?.moved ?? false,
    static: component.coordinates?.static ?? false,
    x: coords.x,
    y: coords.y,
    w: coords.w,
    h: coords.h,
    component: buildComponentPayload(componentKey, coords, instanceId),
  };
};
/**
 * Compares the fields used by the dashboard mapping.
 * The nested `component` payload is derived from these same fields,
 * so comparing primitive fields avoids deep serialization and needless renders.
 */

const areGridComponentsEqual = (
  current: GridComponent[],
  next: GridComponent[]
): boolean => {
  if (current === next) {
    return true;
  }
  if (current.length !== next.length) {
    return false;
  }
  return current.every((item, index) => {
    const other = next[index];
    return (
      item.id === other.id &&
      item.key === other.key &&
      item.componentKey === other.componentKey &&
      item.title === other.title &&
      item.moved === other.moved &&
      item.static === other.static &&
      item.x === other.x &&
      item.y === other.y &&
      item.w === other.w &&
      item.h === other.h
    );
  });
};

export const ComponentsContextProvider: FC<{
  children: ReactNode;
  initialMap?: ComponentMap;
  initialComponents?: GridComponent[];
}> = ({
  children,
  initialMap = COMPONENT_MAP,
  initialComponents = [],
}) => {
  const [componentMap, setComponentMap] = useState<ComponentMap>(initialMap);
  const [components, setComponents] = useState<GridComponent[]>(initialComponents);
  const builtInKeys = useMemo(() => new Set(Object.keys(initialMap)), [initialMap]);
  const isBuiltInComponent = useCallback(
    (key: string) => builtInKeys.has(key),
    [builtInKeys]
  );

  /**
   * Synchronizes the dashboard response with local state.
   * Keep this callback stable because the hook may use its identity as an effect dependency.
   * The equality check prevents updates when the hook returns equivalent data.
   */
  const handleDashboardComponents = useCallback(
    (apiData: DashboardComponent[]) => {
      if (!Array.isArray(apiData)) {
        return;
      }
      const mappedComponents = apiData.map(mapDashboardComponent);
      setComponents((prev) =>
        areGridComponentsEqual(prev, mappedComponents) ? prev : mappedComponents
      );
    },
    []
  );
  const { loading, error, refetch } = useDashboardComponents({
    callback: handleDashboardComponents,
  });

  /**
   * Importantísimo para tu GridStack actual:
   * la grilla renderiza con componentMap[node.i], así que cada instancia
   * debe tener su propio alias dentro del mapa usando el id del item.
   */
  useEffect(() => {
    setComponentMap((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const item of components) {
        const baseKey = item.componentKey ?? item.key ?? item.title ?? undefined;
        if (!baseKey) { continue; }
        const baseComponent = prev[baseKey];
        if (baseComponent && !next[item.id]) {
          next[item.id] = baseComponent;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [components]);
  const handleAddComponent = useCallback(
    (
      componentKey?: string,
      opts?: Partial<ComponentOptions>
    ): { success: boolean; reason?: string; added?: GridComponent; } => {
      if (componentKey && !componentMap[componentKey]) {
        return {
          success: false,
          reason: `componentKey "${componentKey}" is not registered`,
        };
      }
      const id = makeId();
      const title = opts?.title ?? componentKey ?? 'New component';
      try {
        const placedNode = placeWidget(id, componentKey, components, opts);
        const added = buildGridComponentFromPlacement({
          id,
          key: componentKey,
          title,
          moved: opts?.moved ?? false,
          staticValue: opts?.static ?? false,
          placedNode,
          fallbackW: placedNode.w,
          fallbackH: placedNode.h,
        });
        const componentToAlias = componentKey ? componentMap[componentKey] : undefined;
        setComponentMap((prev) => ({
          ...prev,
          ...(componentKey && componentToAlias ? { [id]: componentToAlias } : {}),
        }));
        setComponents((prev) => [...prev, added]);
        return { success: true, added };
      } catch (err) {
        return {
          success: false,
          reason: `unexpected error: ${err instanceof Error ? err.message : String(err)
            }`,
        };
      }
    },
    [componentMap, components]
  );
  const registerComponent = useCallback(
    (
      key: string,
      component: ComponentType<Record<string, unknown>>,
      opts?: Partial<ComponentOptions>
    ): { success: boolean; reason?: string; added?: GridComponent; } => {
      if (!key || typeof key !== 'string') {
        return { success: false, reason: 'invalid key' };
      }
      if (!component) {
        return { success: false, reason: 'invalid component' };
      }
      if (componentMap[key]) {
        return { success: false, reason: 'key already registered' };
      }
      const id = makeId();
      const title = opts?.title ?? key;
      try {
        const placedNode = placeWidget(id, key, components, opts);
        const added = buildGridComponentFromPlacement({
          id,
          key,
          title,
          moved: opts?.moved ?? false,
          staticValue: opts?.static ?? false,
          placedNode,
          fallbackW: placedNode.w,
          fallbackH: placedNode.h,
        });
        setComponentMap((prev) => ({
          ...prev,
          [key]: component,
          [id]: component,
        }));
        setComponents((prev) => [...prev, added]);
        return { success: true, added };
      } catch (err) {
        return {
          success: false,
          reason: `unexpected error: ${err instanceof Error ? err.message : String(err)
            }`,
        };
      }
    },
    [componentMap, components]
  );
  const unregisterComponent = useCallback(
    (key: string) => {
      if (!componentMap[key]) {
        return { success: false, reason: 'key not found' };
      }
      setComponentMap((prev: ComponentMap) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      return { success: true };
    },
    [componentMap]
  );
  const removeComponentInstance = useCallback(
    (instanceId: string) => {
      const exists = components.some((item) => item.id === instanceId);
      if (!exists) {
        return { success: false, reason: 'instance not found' };
      }
      setComponents((prev) => prev.filter((item) => item.id !== instanceId));
      setComponentMap((prev) => {
        const next = { ...prev };
        delete next[instanceId];
        return next;
      });
      return { success: true };
    },
    [components]
  );
  const memoValue = useMemo(
    () => ({
      components,
      loading,
      failed: Boolean(error),
      retry: refetch,
      setComponents,
      handleAddComponent,
      registerComponent,
      unregisterComponent,
      removeComponentInstance,
      componentMap,
      isBuiltInComponent,
    }),
    [
      components,
      loading,
      error,
      refetch,
      handleAddComponent,
      registerComponent,
      unregisterComponent,
      removeComponentInstance,
      componentMap,
      isBuiltInComponent,
    ]
  );
  return (
    <ComponentsContext.Provider value={memoValue}>
      {children}
    </ComponentsContext.Provider>
  );
};
