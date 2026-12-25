import { useRef } from 'react'

/**
 * Última respuesta válida de una consulta. Con error, el servidor puede devolver `null` en lugar del turno: tomarlo por
 * «sin turno» desmontaría el conteo que alguien está escribiendo. `key` evita mostrar la respuesta de otra caja.
 */
export const useKeptAnswer = <T>(value: T | undefined, key: string, failed: boolean): T | undefined => {
  const kept = useRef<{ key: string, value: T } | null>(null)
  if (!failed && value !== undefined) {kept.current = { key, value }}
  if (!failed && value !== undefined) {return value}
  return kept.current?.key === key ? kept.current.value : undefined
}
