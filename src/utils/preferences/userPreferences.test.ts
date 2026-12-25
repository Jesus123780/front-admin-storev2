import { ToastPosition } from 'pkg-components'

import {
  applyVisualPreferences,
  normalizeVisualPreferences,
  TOAST_POSITIONS
} from './userPreferences'

describe('userPreferences', () => {
  it('normaliza valores desconocidos a los predeterminados', () => {
    expect(normalizeVisualPreferences({ fontScale: 'huge', density: 'x', reduceMotion: 'no', toastPosition: 'middle' }))
      .toEqual({ fontScale: 'md', density: 'comfortable', reduceMotion: false, toastPosition: 'bottom-left' })
    expect(normalizeVisualPreferences({ fontScale: 'lg', density: 'compact', reduceMotion: true, toastPosition: 'bottom-right' }))
      .toEqual({ fontScale: 'lg', density: 'compact', reduceMotion: true, toastPosition: 'bottom-right' })
  })

  it('ofrece todas las posiciones que admite el Toast', () => {
    expect([...TOAST_POSITIONS].sort()).toEqual(Object.values(ToastPosition).sort())
    for (const toastPosition of TOAST_POSITIONS) {
      expect(normalizeVisualPreferences({ toastPosition }).toastPosition).toBe(toastPosition)
    }
  })

  it('aplica y restablece los atributos de <html>', () => {
    applyVisualPreferences({ fontScale: 'xl', density: 'compact', reduceMotion: true, toastPosition: 'top-left' })
    const root = document.documentElement
    expect(root.dataset.fontScale).toBe('xl')
    expect(root.dataset.density).toBe('compact')
    expect(root.dataset.reduceMotion).toBe('true')

    applyVisualPreferences(null)
    expect(root.dataset.fontScale).toBe('md')
    expect(root.dataset.density).toBe('comfortable')
    expect(root.dataset.reduceMotion).toBeUndefined()
  })
})

describe('caché y script de arranque', () => {
  it('el script aplica solo valores permitidos desde la caché', () => {
    const { cacheVisualPreferences, VISUAL_PREFERENCES_BOOT_SCRIPT } = jest.requireActual('./userPreferences')
    const root = document.documentElement
    root.removeAttribute('data-font-scale')

    cacheVisualPreferences({ fontScale: 'lg', density: 'compact', reduceMotion: false })
    // eslint-disable-next-line no-new-func
    new Function(VISUAL_PREFERENCES_BOOT_SCRIPT)()
    expect(root.dataset.fontScale).toBe('lg')
    expect(root.dataset.density).toBe('compact')

    window.localStorage.setItem('app.visualPreferences', JSON.stringify({ fontScale: '"><img>', density: 'x' }))
    root.removeAttribute('data-font-scale')
    new Function(VISUAL_PREFERENCES_BOOT_SCRIPT)()
    expect(root.dataset.fontScale).toBeUndefined()

    cacheVisualPreferences(null)
    expect(window.localStorage.getItem('app.visualPreferences')).toBeNull()
  })
})
