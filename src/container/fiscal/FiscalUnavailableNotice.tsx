import { AlertInfo } from 'pkg-components'

/** Aviso temporal: el módulo existe, pero aún no está habilitado para expedir. Se retira al completar la habilitación. */
export const FiscalUnavailableNotice = () => (
  <AlertInfo
    message='Estamos trabajando para habilitarla. Por ahora no uses esta función para facturar tus ventas.'
    role='status' title='La facturación electrónica aún no está habilitada: está en proceso' type='warning'
  />
)
