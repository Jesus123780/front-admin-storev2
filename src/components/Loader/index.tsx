import { BootLoader } from 'pkg-components'

export interface LoaderProps {
  label?: string
  inline?: boolean
  exiting?: boolean
}

/** Pantalla de carga de la app: delega en el átomo compartido BootLoader (mismo contrato de props). */
export function Loader({ label = '', inline = false, exiting = false }: LoaderProps) {
  return <BootLoader exiting={exiting} inline={inline} label={label} />
}
