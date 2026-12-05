import dynamic from 'next/dynamic'
import type { ComponentType } from 'react'

// Keep the keys used by saved layouts. Load each widget when the grid mounts it.
export const COMPONENT_MAP: Record<string, ComponentType<Record<string, unknown>>> = {
  DishStore: dynamic(() => import('@/container/main/components/main.dishStore').then(module => module.DishStore)),
  Goal: dynamic(() => import('@/container/main/components/main.goal').then(module => module.Goal)),
  QrCode: dynamic(() => import('@/container/main/components/main.qr').then(module => module.QrCode)),
  SalesDay: dynamic(() => import('@/container/main/components/main.salesDay').then(module => module.SalesDay)),
  ChatStatistic: dynamic(() => import('@/container/ChatStatistic').then(module => module.ChatStatistic)),
  TeamStore: dynamic(() => import('@/container/TeamStore').then(module => module.TeamStore)),
  WhatsAppDashboard: dynamic(() => import('@/container/whatsapp/components/WhatsAppDashboard')),
  Devices: dynamic(() => import('@/container/Devices').then(module => module.Devices)),
  Categories: dynamic(() => import('@/container/categories').then(module => module.Categories)),
  Clients: dynamic(() => import('@/container/clients').then(module => module.Clients)),
  Reports: dynamic(() => import('@/container/reports').then(module => module.Reports)),
  ScheduleTimings: dynamic(() => import('@/container/schedule').then(module => module.ScheduleTimings)),
  TableSeating: dynamic(() => import('@/container/seating').then(module => module.TableSeating)),
  SalesByCategory: dynamic(() => import('@/container/inventory/dashboard/components/SalesByCategoryChart')
    .then(module => module.SalesByCategoryChart as ComponentType<Record<string, unknown>>))
}
