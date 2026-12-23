'use client'

import { useCreateDashboardComponent, useDeleteDashboardComponent } from 'npm-pkg-hook'
import type React from 'react'
import { useContext } from 'react'

import { Context } from '@/context/Context'

import { widgetInfo } from './dashboardCatalog'
import { COMPONENT_MAP } from './widgetCatalog'

type WidgetComponent = React.ComponentType<Record<string, unknown>>

interface PlacedCoordinates { x?: number; y?: number; w?: number; h?: number }

interface ActionResult { success: boolean; reason?: string; added?: unknown }

export interface DashboardWidgetInstance {
  id: string
  key?: string
  componentKey?: string
  title?: string
}

interface UseDashboardWidgetActionsArgs<T extends DashboardWidgetInstance> {
  items: T[]
  componentMap: Record<string, WidgetComponent>
  setComponents: React.Dispatch<React.SetStateAction<T[]>>
  registerComponent: (key: string, component: WidgetComponent) => ActionResult
  unregisterComponent: (key: string) => ActionResult
  removeComponentInstance: (instanceId: string) => ActionResult
  handleAddComponent: (key?: string, opts?: { title?: string }) => ActionResult
  /** Any change to the set of widgets (the desktop grid drops its undo snapshot). */
  onWidgetsChanged?: () => void
  /** A widget was persisted (the desktop grid fits it to its measured content). */
  onWidgetPersisted?: (key: string) => void
}

/**
 * Adds and removes dashboard widgets: optimistic local change, then persistence.
 * Shared by the desktop grid and the mobile layout, so both keep the same widget set
 * and the same stored desktop coordinates (the planner picks the free spot on add).
 */
export const useDashboardWidgetActions = <T extends DashboardWidgetInstance>({
  items,
  componentMap,
  setComponents,
  registerComponent,
  unregisterComponent,
  removeComponentInstance,
  handleAddComponent,
  onWidgetsChanged,
  onWidgetPersisted
}: UseDashboardWidgetActionsArgs<T>) => {
  const { sendNotification } = useContext(Context)
  const [deleteDashboardComponent] = useDeleteDashboardComponent() as [
    (id: string) => Promise<{ success?: boolean; message?: string; id?: string } | undefined>,
    { loading?: boolean; error?: unknown }
  ]
  const [createDashboardComponent] = useCreateDashboardComponent() as [
    (input: {
      idStore?: string
      title?: string
      coordinates: Record<string, unknown>
    }) => Promise<{ success?: boolean; message?: string; data?: unknown } | undefined>,
    { loading?: boolean; error?: unknown }
  ]

  const register = (key: string, component: WidgetComponent): PlacedCoordinates | null => {
    const result = componentMap[key]
      ? handleAddComponent(key, { title: key })
      : registerComponent(key, component)

    if (!result.success) {
      sendNotification({
        title: 'No se pudo agregar',
        description: result.reason || 'Ocurrió un error al agregar el componente',
        backgroundColor: 'error'
      })
      return null
    }

    onWidgetsChanged?.()
    sendNotification({
      title: 'Componente agregado',
      description: `"${widgetInfo(key).title}" se agregó al dashboard`,
      backgroundColor: 'success'
    })
    return (result.added as PlacedCoordinates | undefined) ?? {}
  }

  const addFromCatalog = async (key: string): Promise<void> => {
    const component = componentMap[key] ?? COMPONENT_MAP[key]
    if (!component) {
      sendNotification({
        title: 'Componente no disponible',
        description: `No se encontró el componente "${key}"`,
        backgroundColor: 'error'
      })
      return
    }

    // Optimistic UI: the planner picks its size and the best free spot of the desktop grid.
    const placed = register(key, component)
    if (!placed) { return }

    // `coordinates.name` carries the component key: the mapper and update/delete identify it by it.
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
          static: false
        }
      })
      if (result && result.success === false) {
        sendNotification({
          title: 'No se pudo guardar',
          description: result.message || 'El componente no se guardó en la base de datos',
          backgroundColor: 'error'
        })
        return
      }
      onWidgetPersisted?.(key)
    } catch (error) {
      sendNotification({
        title: 'Error al guardar',
        description: error instanceof Error ? error.message : 'Ocurrió un error al guardar el componente',
        backgroundColor: 'error'
      })
    }
  }

  const removeWidget = async (key: string): Promise<void> => {
    const target = [...items].reverse().find(
      (comp) => comp.id === key || comp.key === key || comp.componentKey === key
    )

    if (!target) {
      sendNotification({
        title: 'Componente no encontrado',
        description: `No hay un componente "${widgetInfo(key).title}" en el dashboard`,
        backgroundColor: 'error'
      })
      return
    }

    // Optimistic UI: remove locally first.
    onWidgetsChanged?.()
    setComponents((prev) => prev.filter((comp) => comp.id !== target.id))
    removeComponentInstance(target.id)

    if (!COMPONENT_MAP[key]) {
      unregisterComponent(key)
    }

    try {
      const result = await deleteDashboardComponent(target.id)
      if (result && result.success === false) {
        sendNotification({
          title: 'No se pudo eliminar',
          description: result.message || 'El componente no se eliminó de la base de datos',
          backgroundColor: 'error'
        })
        return
      }
      sendNotification({
        title: 'Componente eliminado',
        description: `"${widgetInfo(target.componentKey ?? target.key ?? key).title}" se eliminó del dashboard`,
        backgroundColor: 'success'
      })
    } catch (error) {
      sendNotification({
        title: 'Error al eliminar',
        description: error instanceof Error ? error.message : 'Ocurrió un error al eliminar el componente',
        backgroundColor: 'error'
      })
    }
  }

  return { addFromCatalog, removeWidget }
}
