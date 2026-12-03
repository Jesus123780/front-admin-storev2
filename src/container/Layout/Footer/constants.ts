
import type { NavigationItem } from './types'

export const DEFAULT_NAVIGATION_ITEMS = [
  {
    href: '/dashboard',
    icon: 'home',
    label: 'Inicio'
  },
  {
    href: '/configuration',
    icon: 'IconConfig',
    label: 'Ajustes'
  },
  {
    href: '/configuration/profile',
    icon: 'IconUser',
    label: 'Perfil'
  }
] as const satisfies readonly NavigationItem[]

export const MAX_VISIBLE_BADGE_COUNT = 99
