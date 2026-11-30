import { StepActivity } from './components/Forms/StepActivity'
import { StepCero } from './components/Forms/StepCero'
import { StepLegal } from './components/Forms/StepLegal'
import { StepOne } from './components/Forms/StepOne'
import { StepThree } from './components/Forms/StepThree'

export const STEPS_HEADER = ['Crea una tienda', 'Ingresa como invitado']

/** Orden alineado con `MERCHANT_STEPS` (legal/validation.ts). */
export const STEP_TITLES = [
  'Datos iniciales',
  'Información legal',
  'Actividad económica',
  'Ubicación',
  'Confirmación'
]

/** Para qué pedimos cada paso (reduce la desconfianza y el abandono). */
export const STEP_SUBTITLES = [
  'Cuéntanos quién eres y cómo se llama tu tienda.',
  'Los pedimos por ley para facturar y para habilitar cobros en línea cuando los actives.',
  'Es requisito para facturar y para vincularte con pasarelas de pago.',
  'Para entregas, domicilios y para mostrar tu tienda a clientes cercanos.',
  'Revisa que todo esté bien y crea tu tienda.'
]

/** Minutos estimados por paso, para mostrar el tiempo restante. */
export const STEP_MINUTES = [0.5, 1, 0.75, 0.5, 0.25]

export const STEP_COMPONENTS = [
  StepCero,
  StepLegal,
  StepActivity,
  StepOne,
  StepThree
]
