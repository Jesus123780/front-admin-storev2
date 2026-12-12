import path from 'node:path'

import {
 FALLBACK_PLACEHOLDER_SVG, PLACEHOLDER_RELATIVE_PATH, placeholderCandidates 
} from './placeholder'

describe('placeholderCandidates', () => {
  it('en desarrollo usa la carpeta de trabajo', () => {
    expect(placeholderCandidates({}, '/repo/front')).toEqual([path.resolve('/repo/front', PLACEHOLDER_RELATIVE_PATH)])
  })

  it('empaquetada: primero la carpeta de la app que publica el escritorio, luego la de trabajo', () => {
    expect(placeholderCandidates({ POS_APP_DIR: '/Applications/POS.app/Contents/Resources/app.asar/app' }, '/')).toEqual([
      path.resolve('/Applications/POS.app/Contents/Resources/app.asar/app', PLACEHOLDER_RELATIVE_PATH),
      path.resolve('/', PLACEHOLDER_RELATIVE_PATH)
    ])
  })

  it('no repite rutas ni acepta valores vacíos', () => {
    expect(placeholderCandidates({ POS_APP_DIR: '/app' }, '/app')).toHaveLength(1)
    expect(placeholderCandidates({ POS_APP_DIR: '   ' }, '/app')).toEqual([path.resolve('/app', PLACEHOLDER_RELATIVE_PATH)])
    expect(placeholderCandidates({}, '')).toEqual([])
  })

  it('el marcador de respaldo es un SVG autocontenido', () => {
    expect(FALLBACK_PLACEHOLDER_SVG.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true)
    expect(FALLBACK_PLACEHOLDER_SVG).not.toMatch(/<script|href=|url\(/i)
  })
})
