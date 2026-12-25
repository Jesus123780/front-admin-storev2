import type { SettingsSectionSchema, SettingsValues } from 'pkg-components'

import { DEFAULT_VISUAL_PREFERENCES, TOAST_POSITIONS, type ToastPlacement } from '../../../utils/preferences/userPreferences'
import { PRODUCTS_START_PAGE } from '../../../utils/startPage'

export { normalizeStartPage, PRODUCTS_START_PAGE } from '../../../utils/startPage'

/**
 * Personal preferences, ConfigurationScope.USER: the backend stores them under
 * the authenticated user id, so every employee keeps an isolated copy.
 */
export const USER_PREFERENCES_COMPONENT = 'UserPreferences'

export const USER_PREFERENCES_DEFAULTS: SettingsValues = {
  language: 'es',
  startPage: '/dashboard',
  openInDesktop: false,
  fontScale: 'md',
  density: 'comfortable',
  reduceMotion: false,
  tablePageSize: '20',
  confirmBeforeDelete: true,
  keyboardShortcuts: true,
  soundEnabled: true,
  soundVolume: 70,
  voiceAnnouncements: true,
  toastPosition: DEFAULT_VISUAL_PREFERENCES.toastPosition,
  showOrderToasts: true,
  quietHoursEnabled: false,
  quietHoursFrom: '22:00',
  quietHoursTo: '07:00'
}

const TOAST_POSITION_LABELS: Record<ToastPlacement, string> = {
  'top-left': 'Arriba a la izquierda',
  'top-center': 'Arriba al centro',
  'top-right': 'Arriba a la derecha',
  'center-left': 'Centro a la izquierda',
  center: 'Centro de la pantalla',
  'center-right': 'Centro a la derecha',
  'bottom-left': 'Abajo a la izquierda',
  'bottom-center': 'Abajo al centro',
  'bottom-right': 'Abajo a la derecha'
}

export const USER_PREFERENCES_SECTIONS: SettingsSectionSchema[] = [
  {
    id: 'general',
    title: 'General',
    fields: [
      // 'language' stays in the defaults but is hidden until the app has i18n.
      {
        key: 'startPage',
        label: 'Página de inicio',
        description: 'Pantalla que se abre al iniciar sesión.',
        type: 'select',
        options: [
          { label: 'Dashboard', value: '/dashboard' },
          { label: 'Ventas', value: '/sales' },
          { label: 'Pedidos', value: '/orders' },
          { label: 'Productos', value: PRODUCTS_START_PAGE }
        ]
      },
      {
        key: 'openInDesktop',
        label: 'Abrir en la aplicación de escritorio',
        description: 'Al iniciar sesión en el navegador, ofrece abrir la app instalada ya con tu sesión. El navegador pedirá confirmación.',
        type: 'toggle'
      }
    ]
  },
  {
    id: 'appearance',
    title: 'Apariencia',
    description: 'El tema claro/oscuro se cambia desde el encabezado.',
    fields: [
      {
        key: 'fontScale',
        label: 'Tamaño de texto',
        description: 'Ajusta proporcionalmente textos y espacios de toda la app.',
        type: 'segmented',
        options: [
          { label: 'Pequeño', value: 'sm' },
          { label: 'Normal', value: 'md' },
          { label: 'Grande', value: 'lg' },
          { label: 'Muy grande', value: 'xl' }
        ]
      },
      {
        key: 'density',
        label: 'Densidad',
        description: 'Compacta reduce los espacios para ver más información.',
        type: 'segmented',
        options: [
          { label: 'Cómoda', value: 'comfortable' },
          { label: 'Compacta', value: 'compact' }
        ]
      },
      { key: 'reduceMotion', label: 'Reducir animaciones', type: 'toggle' }
    ]
  },
  {
    id: 'workflow',
    title: 'Flujo de trabajo',
    fields: [
      {
        key: 'tablePageSize',
        label: 'Filas por página',
        type: 'select',
        options: ['10', '20', '50', '100'].map((value) => ({ label: value, value }))
      },
      { key: 'confirmBeforeDelete', label: 'Confirmar antes de eliminar', type: 'toggle' },
      { key: 'keyboardShortcuts', label: 'Atajos de teclado', type: 'toggle' }
    ]
  },
  {
    id: 'alerts',
    title: 'Sonidos y avisos',
    description: 'Solo afecta tu sesión, no la de tus compañeros.',
    fields: [
      { key: 'soundEnabled', label: 'Sonidos', type: 'toggle' },
      {
        key: 'soundVolume',
        label: 'Volumen',
        type: 'number',
        min: 0,
        max: 100,
        step: 10,
        suffix: '%',
        disabledWhen: (values) => !values.soundEnabled
      },
      {
        key: 'voiceAnnouncements',
        label: 'Anunciar cobros por voz',
        type: 'toggle',
        disabledWhen: (values) => !values.soundEnabled
      },
      { key: 'showOrderToasts', label: 'Mostrar avisos de pedidos en pantalla', type: 'toggle' },
      {
        key: 'toastPosition',
        label: 'Posición de los avisos',
        type: 'select',
        options: TOAST_POSITIONS.map((value) => ({ label: TOAST_POSITION_LABELS[value], value }))
      },
      { key: 'quietHoursEnabled', label: 'Horario silencioso', type: 'toggle' },
      { key: 'quietHoursFrom', label: 'Desde', type: 'time', hiddenWhen: (values) => !values.quietHoursEnabled },
      { key: 'quietHoursTo', label: 'Hasta', type: 'time', hiddenWhen: (values) => !values.quietHoursEnabled }
    ]
  }
]
