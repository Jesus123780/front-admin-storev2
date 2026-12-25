import type { KeyboardEvent } from 'react'

const FIELDS = 'input:not(:disabled), textarea:not(:disabled)'

/**
 * Enter en un conteo pasa al campo siguiente en vez de enviar el formulario: con teclado numérico es la forma
 * natural de avanzar, y enviarlo guardaría un arqueo a medias. Se pone en el contenedor de los campos.
 */
export const advanceOnEnter = (event: KeyboardEvent<HTMLElement>): void => {
  const { target, currentTarget } = event
  if (event.key !== 'Enter' || !(target instanceof HTMLInputElement)) {return}
  event.preventDefault()
  // Mantener pulsado no debe recorrer el conteo ni llegar al botón de confirmar.
  if (event.repeat) {return}
  const scope = currentTarget.closest('form, section') ?? currentTarget
  const after = (element: Element) => Boolean(target.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING)
  const field = Array.from(scope.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(FIELDS)).find(after)
  // Sin más campos: la acción principal es el último botón. Solo recibe el foco.
  const next = field ?? Array.from(scope.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')).filter(after).pop()
  next?.focus()
  if (field instanceof HTMLInputElement && field.type === 'number') {field.select()}
}
