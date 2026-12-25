import {
 useCallback, useEffect, useRef, useState 
} from 'react'

/**
 * Borrador de datos guardados. Una relectura no borra lo que se está escribiendo: los valores nuevos se cargan si no hay
 * cambios sin guardar, si cambió la identidad (otro cliente) o tras guardar.
 * @param initial valores guardados o de partida.
 * @param identity a quién pertenecen los datos.
 */
export const useSavedDraft = <T,>(initial: T, identity = '') => {
  const key = JSON.stringify(initial)
  const [values, setValues] = useState(initial)
  /** `start`: valores con los que se comparan los cambios. `seen`: última versión de partida atendida. */
  const [base, setBase] = useState({ start: key, seen: key, identity })
  const latest = useRef(key)
  latest.current = key
  const dirty = JSON.stringify(values) !== base.start

  const load = useCallback((next: string) => {
    setValues(JSON.parse(next) as T)
    setBase({ start: next, seen: next, identity })
  }, [identity])
  useEffect(() => {
    if (base.identity !== identity || (base.seen !== key && !dirty)) {load(key)}
  }, [base, dirty, identity, key, load])

  const reset = useCallback(() => { load(latest.current) }, [load])
  /** Lo enviado quedó guardado: deja de contar como cambio, aunque la relectura tarde o falle. */
  const saved = () => {
    if (latest.current !== key) {load(latest.current)} else {setBase({ start: JSON.stringify(values), seen: key, identity })}
  }

  return { values, setValues, start: JSON.parse(base.start) as T, dirty, reset, saved }
}
