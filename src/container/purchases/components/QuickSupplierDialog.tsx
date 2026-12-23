'use client'

import { type ThirdParty, useThirdPartyMutations } from 'npm-pkg-hook'
import { useContext, useRef } from 'react'

import { Context } from '../../../context/Context'
import {
 type SupplierFormValues,toFlags, toInput 
} from '../../suppliers/form'
import { SupplierDialog, type SupplierSaveOutcome } from '../../suppliers/SupplierDialog'
import { fieldOfServerError, latestVersion } from '../../suppliers/validation'

interface QuickSupplierDialogProps {
  open: boolean
  onClose: () => void
  /** Proveedor confirmado por el backend, para seleccionarlo donde se pidió el alta. */
  onCreated: (supplier: ThirdParty) => void
  /** Con un proveedor, el diálogo edita sus datos en lugar de crear uno nuevo. */
  supplier?: ThirdParty | null
  /** Edición confirmada por el backend (datos o nueva versión de la información tributaria). */
  onUpdated?: () => void
  /** Permite programar una nueva versión de la información tributaria al editar. */
  canScheduleProfile?: boolean
  canReadProfiles?: boolean
}

/**
 * Alta o edición de proveedor sin salir del flujo de compra. Mismo formulario y validaciones del módulo de
 * proveedores; el backend crea el tercero y su perfil tributario en una transacción. Al editar, un cambio
 * tributario se programa como nueva versión (no reescribe la vigente), igual que en Proveedores.
 * @param props
 * @returns Diálogo de alta o edición.
 */
export const QuickSupplierDialog = ({ open, onClose, onCreated, supplier = null, onUpdated, canScheduleProfile = false, canReadProfiles = false }: QuickSupplierDialogProps) => {
  const mutations = useThirdPartyMutations()
  const { sendNotification } = useContext(Context)

  /** Última versión guardada desde aquí: reintentar el cambio tributario no debe chocar con el propio guardado. */
  const ownVersion = useRef(new Map<string, string>())
  const update = async (values: SupplierFormValues, current: ThirdParty): Promise<SupplierSaveOutcome> => {
    try {
      const result = await mutations.updateThirdParty(current.id, toInput(values), latestVersion(current.updatedAt, ownVersion.current.get(current.id)))
      if (result?.success && result.thirdParty) {ownVersion.current.set(current.id, result.thirdParty.updatedAt)}
      if (result?.success) {onUpdated?.()}
      return result ?? { success: false, message: 'No se pudo confirmar el guardado del proveedor.' }
    } catch {
      return { success: false, message: 'No se pudo confirmar el guardado. Revisa tu conexión.' }
    }
  }

  const scheduleProfile = async (current: ThirdParty, values: SupplierFormValues, validFrom: string, reason: string, correctsVersionId?: string | null) => {
    try {
      const result = await mutations.scheduleTaxProfile(current.id, { ...toFlags(values), validFrom, reason }, correctsVersionId)
      if (!result?.success && result?.message) {sendNotification({ title: 'No se pudo programar el cambio', description: result.message, backgroundColor: 'error' })}
      if (result?.success) {onUpdated?.()}
      return Boolean(result?.success)
    } catch {
      return false
    }
  }

  const save = async (values: SupplierFormValues, current: ThirdParty | null): Promise<SupplierSaveOutcome> => {
    if (current) {return await update(values, current)}
    const result = await mutations.createThirdParty(toInput(values), toFlags(values))
    if (!result?.success || !result.thirdParty) {
      // Los errores de un campo los muestra el formulario junto al campo; el resto, como aviso.
      if (!fieldOfServerError(result?.code, result?.message)) {
        sendNotification({ title: 'No se pudo crear el proveedor', description: result?.message ?? 'Error inesperado', backgroundColor: 'error' })
      }
      return { success: false, code: result?.code ?? null, message: result?.message ?? null }
    }
    onCreated(result.thirdParty)
    sendNotification({ title: 'Proveedor creado', description: `${result.thirdParty.name} quedó seleccionado.`, backgroundColor: 'success' })
    return { success: true }
  }

  return (
    <SupplierDialog
      onClose={onClose}
      canReadProfiles={canReadProfiles}
      canScheduleProfile={canScheduleProfile}
      onSaved={(_values, mode) => { if (mode === 'edit') {sendNotification({ title: 'Proveedor actualizado', description: 'Los cambios ya se reflejan en esta factura.', backgroundColor: 'success' })} }}
      onScheduleProfile={scheduleProfile}
      onSubmit={save}
      state={open ? (supplier ? { mode: 'edit', supplier } : { mode: 'create' }) : null}
      submitting={mutations.saving}
    />
  )
}
