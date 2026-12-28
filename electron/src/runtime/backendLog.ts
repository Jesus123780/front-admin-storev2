import { RotatingLog } from './rotatingLog'

/** Una línea más larga se corta antes de buscar datos sensibles (RotatingLog guarda como mucho 4096). */
const MAX_LINE = 8192

const RULES: Array<[RegExp, string]> = [
  // Cuerpo de una llave o certificado PEM: una línea entera en base64.
  [/^\s*[A-Za-z0-9+/=]{60,}\s*$/g, '[clave]'],
  [/(?<![\w-])((?:authorization|(?:set-)?cookie)["']?\s*[:=]\s*).+/gi, '$1[oculto]'],
  [/\b(bearer|basic)\s+[^\s"',;]+/gi, '$1 [oculto]'],
  [/(?<![\w-])([\w-]*(?:token|secret|password|passwd|pwd|clave|contraseña|otp|api[-_]?key|[-_]key)["']?\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;&}]+)/gi, '$1[oculto]'],
  [/(:\/\/)[^\s/@]+@/g, '$1[oculto]@'],
  [/(?<![\w-])eyJ[\w-]+\.[\w-]+(?:\.[\w-]*)?/g, '[token]'],
  [/(?<![\w.+-])[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[correo]'],
  [/(?<![\w-])[A-Fa-f0-9]{32,}(?![\w-])/g, '[clave]'],
  // Mayúsculas, minúsculas y cifras mezcladas: un secreto, no el nombre de una migración ni un UUID.
  [/(?<![\w-])(?=[\w-]*\d)(?=[\w-]*[a-z])(?=[\w-]*[A-Z])[\w-]{32,}/g, '[clave]'],
  // Celular (3xx) o fijo (60x) de Colombia, con o sin indicativo y separadores; y otros con «+».
  [/(?<!\d)(?:\+?57[\s.-]?)?\(?(?:3\d{2}|60\d)\)?[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}(?!\d)/g, '[teléfono]'],
  [/\+\d[\d\s.-]{7,14}\d/g, '[teléfono]']
]

/** Quita tokens, claves, correos y teléfonos de una línea del backend. */
export const redactLine = (line: string): string =>
  RULES.reduce((text, [pattern, replacement]) => text.replace(pattern, replacement), line.slice(0, MAX_LINE))

/**
 * Registro local de la salida del backend: 4 archivos de 5 MB como mucho. Se queda en este equipo; la persona
 * decide si se lo entrega a soporte.
 */
export const backendLog = (file: string): (line: string) => void => {
  const log = new RotatingLog(file)
  return line => { log.write(`${new Date().toISOString()} ${redactLine(line)}`) }
}
