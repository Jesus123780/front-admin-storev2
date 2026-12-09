/**
 * Centra el elemento solo en su contenedor con scroll más cercano.
 * `scrollIntoView` también desplaza ancestros con `overflow: hidden` y descuadra el layout de la app.
 */
export const scrollWithinParent = (node: HTMLElement): void => {
  let parent = node.parentElement
  while (parent) {
    const { overflowY } = window.getComputedStyle(parent)
    if ((overflowY === 'auto' || overflowY === 'scroll') && parent.scrollHeight > parent.clientHeight) {break}
    parent = parent.parentElement
  }
  if (!parent) {return}
  const target = node.getBoundingClientRect()
  const box = parent.getBoundingClientRect()
  const top = parent.scrollTop + (target.top - box.top) - (box.height - target.height) / 2
  parent.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
}

