'use client'

import { type ReceivedFiscalDocument, useReceivedFiscalDocument } from 'npm-pkg-hook'
import {
  Button, CollapsibleSection, Text
} from 'pkg-components'
import {
 useEffect, useRef, useState 
} from 'react'

import { money } from '../invoice-format'
import type { DraftHeader } from './invoice-draft'
import {
 headerFromXml, MAX_XML_BYTES, xmlProblem 
} from './received-xml'
import styles from './wizard.module.css'

interface ReceivedXmlProps {
  document: ReceivedFiscalDocument | null
  supplierDocNumber: string | null
  today: string
  disabled: boolean
  onRead: (document: ReceivedFiscalDocument, header: DraftHeader) => void
  onClear: () => void
}

/** Líneas del archivo, para comparar con lo que se registra. No se asocian solas: el código del proveedor no es el del comercio. */
export const ReceivedLines = ({ document }: { document: ReceivedFiscalDocument }) => (
  <CollapsibleSection density='compact' headingLevel={3} summary={money(document.total)} title={`Productos del XML (${document.lines.length})`}>
    <div className={styles.reviewLines}>
      <table className={styles.reviewTable}>
        <thead><tr><th scope='col'>Producto</th><th className={styles.right} scope='col'>Cantidad</th><th className={styles.right} scope='col'>Precio</th><th className={styles.right} scope='col'>Subtotal</th><th className={styles.right} scope='col'>Impuesto</th></tr></thead>
        <tbody>
          {document.lines.map((line, index) => (
            <tr key={`${index}-${line.code ?? ''}`}>
              <td>{line.description}{line.code && <span className={styles.muted}> · {line.code}</span>}</td>
              <td className={styles.right}>{Number(line.quantity)}</td>
              <td className={styles.right}>{money(line.unitPrice)}</td>
              <td className={styles.right}>{money(line.net)}</td>
              <td className={styles.right}>{line.taxes.length === 0 ? '—' : line.taxes.map(tax => `${money(tax.amount)}${tax.rate ? ` (${Number(tax.rate)} %)` : ''}`).join(' + ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </CollapsibleSection>
)

/** Llena los datos del documento con el XML que envió el proveedor. Solo lee: no registra ni consulta a la DIAN. */
export const ReceivedXml = ({ document, supplierDocNumber, today, disabled, onRead, onClear }: ReceivedXmlProps) => {
  const reader = useReceivedFiscalDocument()
  const input = useRef<HTMLInputElement>(null)
  const [problem, setProblem] = useState<string | null>(null)
  // Una lectura solo se aplica si nada cambió mientras tanto: ni otro archivo, ni se cerró el paso, ni se quitó.
  const turn = useRef(0)
  const current = useRef({ supplierDocNumber, today, onRead })
  current.current = { supplierDocNumber, today, onRead }
  useEffect(() => () => { turn.current++ }, [])

  const pick = async (file: File | undefined) => {
    if (input.current) {input.current.value = ''}
    if (!file) {return}
    setProblem(null)
    if (!/\.xml$/i.test(file.name)) { setProblem('Elige el archivo .xml. Si te llegó un .zip, descomprímelo primero.'); return }
    if (file.size > MAX_XML_BYTES) { setProblem('El archivo supera 10 MB.'); return }
    const own = ++turn.current
    const xml = await file.text()
    if (own !== turn.current) {return}
    const read = await reader.read(xml)
    if (!read || own !== turn.current) {return}
    // Contra el proveedor vigente, no contra el que había al elegir el archivo.
    const issue = xmlProblem(read, current.current.supplierDocNumber, current.current.today)
    if (issue) { setProblem(issue); return }
    current.current.onRead(read, headerFromXml(read))
  }
  const failure = problem ?? reader.error

  return (
    <section aria-label='Factura electrónica en XML' className={styles.reviewCard}>
      <div className={styles.xmlHead}>
        <div>
          <Text size='sm' weight='bold'>{document ? `Leído del XML: ${document.number}` : '¿Tienes el XML de la factura?'}</Text>
          <Text color='gray-dark' size='sm'>
            {document
              ? `${document.supplier.name} · a nombre de ${document.customer.name || 'sin nombre'} (${document.customer.documentNumber || 'sin documento'}) · ${money(document.total)}`
              : 'Llena el número, las fechas y el CUFE sin escribirlos.'}
          </Text>
        </div>
        <input accept='.xml,text/xml,application/xml' aria-label='Archivo XML de la factura' disabled={disabled || reader.loading} hidden onChange={event => { void pick(event.target.files?.[0]) }} ref={input} type='file' />
        {document && <Button disabled={disabled} onClick={() => { turn.current++; reader.clear(); setProblem(null); onClear() }} type='button'>Quitar</Button>}
        <Button disabled={disabled || reader.loading} loading={reader.loading} onClick={() => { input.current?.click() }} type='button'>{document ? 'Cambiar archivo' : 'Cargar XML'}</Button>
      </div>
      {failure && <p className={styles.alert} role='alert'>{failure}</p>}
      {document && (
        <>
          {document.warnings.length > 0 && <ul className={styles.xmlWarnings}>{document.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>}
          <Text color='gray-dark' size='sm'>
            {document.declaredValidated ? 'El archivo incluye una respuesta de aceptación de la DIAN, sin comprobar. ' : 'El archivo no incluye la aceptación de la DIAN. '}
            Confírmala con el CUFE en el portal de la DIAN.
          </Text>
          <ReceivedLines document={document} />
        </>
      )}
    </section>
  )
}
