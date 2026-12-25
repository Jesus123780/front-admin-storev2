/**
 * Imprime un fragmento ya dibujado, con sus estilos, en un marco aparte: el resto de la página no se imprime.
 * @param node fragmento a imprimir.
 * @param title nombre del documento, que el navegador propone al guardar en PDF.
 */
export const printNode = (node: HTMLElement, title: string): void => {
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden'
  document.body.appendChild(frame)
  const target = frame.contentDocument
  const view = frame.contentWindow
  if (!target || !view) { frame.remove(); return }
  target.title = title
  const pending: Array<Promise<unknown>> = []
  document.querySelectorAll('style, link[rel="stylesheet"]').forEach(source => {
    const copy = target.importNode(source, true) as HTMLElement
    if (copy.tagName === 'LINK') {pending.push(new Promise(resolve => { copy.onload = resolve; copy.onerror = resolve }))}
    target.head.appendChild(copy)
  })
  target.body.style.cssText = 'margin:0;background:#fff'
  target.body.appendChild(target.importNode(node, true))
  const previous = document.title
  // Al guardar en PDF algunos navegadores toman el nombre de la página principal.
  view.addEventListener('afterprint', () => { document.title = previous; frame.remove() }, { once: true })
  // Una hoja de estilos que no responda no debe impedir la impresión.
  const styled = Promise.race([Promise.all(pending), new Promise(resolve => { setTimeout(resolve, 3000) })])
  void styled.then(() => { document.title = title; view.focus(); view.print() })
}

/**
 * Descarga un contenido como archivo.
 * @param content texto o bytes.
 * @param name nombre del archivo.
 * @param type tipo de contenido.
 */
export const downloadFile = (content: string | Uint8Array, name: string, type: string): void => {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => { URL.revokeObjectURL(url) }, 1000)
}
