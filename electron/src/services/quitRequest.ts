/**
 * Salida pedida desde la interfaz (botón de apagado del menú): confirma con un
 * diálogo nativo antes de cerrar, porque un toque accidental en caja no debe
 * apagar la aplicación.
 */
export interface QuitPrompt {
  type: 'question'
  title: string
  message: string
  detail: string
  buttons: string[]
  defaultId: number
  cancelId: number
  noLink: boolean
}

export const QUIT_CHANNEL = 'app:quit'

const QUIT_BUTTON = 0
const CANCEL_BUTTON = 1

export const quitPrompt = (appName: string): QuitPrompt => ({
  type: 'question',
  title: 'Salir',
  message: `¿Salir de ${appName}?`,
  detail: 'Se detendrán los servicios de este equipo. Los dispositivos conectados por la red local dejarán de funcionar hasta que la abras de nuevo.',
  buttons: ['Salir', 'Cancelar'],
  // Enter no apaga: el foco inicial queda en «Cancelar».
  defaultId: CANCEL_BUTTON,
  cancelId: CANCEL_BUTTON,
  noLink: true
})

export interface QuitDeps {
  appName: string
  ask: (prompt: QuitPrompt) => Promise<number>
  quit: () => void
}

let asking = false

/** Devuelve true si el usuario confirmó y se inició el cierre. */
export const requestQuit = async ({ appName, ask, quit }: QuitDeps): Promise<boolean> => {
  // Un segundo clic mientras el diálogo está abierto no abre otro.
  if (asking) {return false}
  asking = true
  try {
    const response = await ask(quitPrompt(appName))
    if (response !== QUIT_BUTTON) {return false}
    quit()
    return true
  } finally {
    asking = false
  }
}
