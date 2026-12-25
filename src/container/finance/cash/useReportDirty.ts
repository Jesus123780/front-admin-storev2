import { useEffect, useRef } from 'react'

/** Avisa a la página si el formulario tiene datos sin guardar. Al desmontarse deja de haberlos. */
export const useReportDirty = (dirty: boolean, onDirty: (dirty: boolean) => void): void => {
  const report = useRef(onDirty)
  report.current = onDirty
  useEffect(() => { report.current(dirty) }, [dirty])
  useEffect(() => () => { report.current(false) }, [])
}
