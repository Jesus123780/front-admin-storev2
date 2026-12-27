'use client'

import {
 SUPPLIER_IMPORT_DRAFT_STATUSES, SUPPLIER_IMPORT_FINAL_STATUSES, useSupplierImport, useSupplierImportProgress 
} from 'npm-pkg-hook'
import {
 useContext, useEffect, useRef 
} from 'react'

import { Context } from '../../../context/Context'

const Follow = ({ jobId }: { jobId: string }) => {
  const { sendNotification } = useContext(Context)
  const { progress, finished } = useSupplierImportProgress(jobId)
  const notified = useRef(false)
  const saved = progress ? progress.processedRows - progress.failedRows : 0
  const failed = progress?.failedRows ?? 0
  const status = progress?.status
  useEffect(() => {
    if (!finished || notified.current) {return}
    notified.current = true
    sendNotification({
      title: 'Importar proveedores',
      description: `${status === 'FAILED' ? 'La importación se detuvo por un error y quedaron proveedores sin guardar' : status === 'CANCELLED' ? 'La importación se canceló' : 'La importación terminó'}: ${saved} guardados${failed > 0 ? ` y ${failed} con error. Abre «Importar» para ver el motivo` : status === 'FAILED' ? '. Abre «Importar» para reintentar' : ''}.`,
      backgroundColor: status === 'FAILED' ? 'error' : status === 'COMPLETED' ? 'success' : 'warning'
    })
  }, [failed, finished, saved, sendNotification, status])
  return null
}

/** Con la ventana cerrada sigue la importación confirmada: al terminar avisa y el directorio (que el hook renueva) muestra lo guardado. */
export const ImportWatch = ({ jobId }: { jobId: string }) => {
  const { job } = useSupplierImport(jobId)
  // Empieza al verlo en marcha (quizá se cerró la ventana mientras se confirmaba) y ya no lo suelta: el final llega por aquí.
  const following = useRef(false)
  if (job && !SUPPLIER_IMPORT_DRAFT_STATUSES.includes(job.status) && !SUPPLIER_IMPORT_FINAL_STATUSES.includes(job.status)) {following.current = true}
  return following.current ? <Follow jobId={jobId} /> : null
}
