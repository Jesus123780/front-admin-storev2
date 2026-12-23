'use client'

import { ApolloError } from '@apollo/client'
import {
  type Client,
  CLIENT_STATE,
  type ClientMutationResult,
  useCreateClient,
  useDeleteClients,
  useEditClient,
  useSetClientStatus
} from 'npm-pkg-hook'
import {
 useCallback, useMemo, useRef, useState 
} from 'react'

import { newIdempotencyKey } from '@/utils/session/idempotencyKey'

import type { ClientNotify } from './types'
import type { ClientFormValues } from './validation'
import { normalizeClientText } from './validation'

/** Mensaje legible para un código de resultado del backend. */
export const messageForClientCode = (result: ClientMutationResult): string => {
  switch (result.code) {
    case 'CONFLICT':
      return 'El cliente fue modificado por otro usuario. Se recargó la lista.'
    case 'NOT_FOUND':
      return 'El cliente ya no está disponible.'
    case 'DUPLICATE_DOCUMENT':
      return 'Ya existe un cliente con ese documento.'
    case 'HAS_HISTORY':
      return result.message || 'El cliente tiene ventas asociadas y no puede eliminarse. Desactívalo para conservar su historial.'
    default:
      return result.message || 'No fue posible completar la operación.'
  }
}

/**
 * Mensaje para errores de transporte o del servidor. Nunca muestra el detalle técnico
 * (SQL, trazas): el comerciante solo ve qué pasó y qué puede hacer.
 */
export const messageForTransportError = (error: unknown): string => {
  if (error instanceof ApolloError && error.networkError) {
    return 'No hay conexión con el servidor local. Revisa que esté en ejecución e inténtalo de nuevo.'
  }
  return 'Ocurrió un problema al procesar la solicitud. Inténtalo de nuevo en unos segundos.'
}

/** Clave de exclusión mutua para altas (no hay cliente aún). */
const CREATE_KEY = '__create__'

export interface ClientActionOutcome {
  ok: boolean
  code?: string | null
  message: string
}

/**
 * Acciones de cliente (estado, eliminación y edición) con notificaciones y
 * protección contra doble envío. Cada acción espera la confirmación del backend.
 */
export const useClientActions = (sendNotification: ClientNotify) => {
  const [setStatusMutation, { loading: statusLoading }] = useSetClientStatus({})
  const [deleteMutation, { loading: deleteLoading }] = useDeleteClients({})
  const [editMutation, { loading: editLoading }] = useEditClient({})
  const [createMutation, { loading: createLoading }] = useCreateClient({})
  const [pendingId, setPendingId] = useState<string | null>(null)
  const inFlight = useRef(new Set<string>())
  // Clave del alta en curso: si se perdió la respuesta, reintentar no registra al cliente dos veces.
  const createKey = useRef<string | null>(null)

  const notify = useCallback((outcome: ClientActionOutcome) => {
    sendNotification({
      title: outcome.ok ? 'Listo' : 'No se pudo completar',
      description: outcome.message,
      backgroundColor: outcome.ok ? 'success' : 'error'
    })
  }, [sendNotification])

  /** Ejecuta una operación una sola vez por cliente mientras está en curso. */
  const runOnce = useCallback(async (cliId: string, operation: () => Promise<ClientActionOutcome>): Promise<ClientActionOutcome> => {
    if (inFlight.current.has(cliId)) {return { ok: false, message: 'La operación ya está en curso.' }}
    inFlight.current.add(cliId)
    setPendingId(cliId)
    try {
      const outcome = await operation()
      notify(outcome)
      return outcome
    } catch (error) {
      const outcome = { ok: false, message: messageForTransportError(error) }
      notify(outcome)
      return outcome
    } finally {
      inFlight.current.delete(cliId)
      setPendingId(null)
    }
  }, [notify])

  const setStatus = useCallback((client: Client, activate: boolean) => {
    const cliId = String(client.cliId)
    const target = activate ? CLIENT_STATE.ACTIVE : CLIENT_STATE.INACTIVE
    return runOnce(cliId, async () => {
      const response = await setStatusMutation({ variables: { cliId, clState: target } })
      const result = response.data?.setClientStatus
      if (!result?.success) {return { ok: false, code: result?.code, message: messageForClientCode(result ?? {}) }}
      return { ok: true, message: result.message ?? (activate ? 'Cliente reactivado' : 'Cliente desactivado') }
    })
  }, [runOnce, setStatusMutation])

  const remove = useCallback((client: Client) => {
    const cliId = String(client.cliId)
    return runOnce(cliId, async () => {
      const response = await deleteMutation({ variables: { cliId, clState: CLIENT_STATE.DELETED } })
      const result = response.data?.deleteClient
      if (!result?.success) {return { ok: false, code: result?.code, message: messageForClientCode(result ?? {}) }}
      return { ok: true, message: result.message ?? 'Cliente eliminado' }
    })
  }, [deleteMutation, runOnce])

  /** Alta de cliente. Solo confirma éxito cuando el backend responde success. */
  const create = useCallback((values: ClientFormValues) => {
    return runOnce(CREATE_KEY, async () => {
      createKey.current ??= newIdempotencyKey()
      const response = await createMutation({
        variables: {
          input: {
            clientName: normalizeClientText(values.clientName),
            clientLastName: normalizeClientText(values.clientLastName) || null,
            ClientAddress: normalizeClientText(values.ClientAddress) || null,
            clientNumber: normalizeClientText(values.clientNumber) || null,
            ccClient: normalizeClientText(values.ccClient) || null,
            gender: Number(values.gender),
            createKey: createKey.current
          }
        }
      })
      const result = response.data?.createClients
      // Hubo respuesta (registrado o rechazado): la próxima alta es otra. Sin respuesta se conserva la clave.
      if (result) {createKey.current = null}
      if (!result?.success) {
        return { ok: false, message: result?.message || result?.errors?.[0]?.message || 'No fue posible registrar el cliente.' }
      }
      return { ok: true, message: result.message || 'Cliente registrado con éxito' }
    })
  }, [createMutation, runOnce])

  /** Edita solo si hay cambios reales; envía la versión mostrada para detectar conflictos. */
  const edit = useCallback((client: Client, values: ClientFormValues) => {
    const cliId = String(client.cliId)
    return runOnce(cliId, async () => {
      const response = await editMutation({
        variables: {
          input: {
            cliId,
            clientName: normalizeClientText(values.clientName),
            clientLastName: normalizeClientText(values.clientLastName) || null,
            ClientAddress: normalizeClientText(values.ClientAddress) || null,
            clientNumber: normalizeClientText(values.clientNumber) || null,
            ccClient: normalizeClientText(values.ccClient) || null,
            gender: Number(values.gender),
            updateAt: client.updateAt
          }
        }
      })
      const result = response.data?.editOneClient
      if (!result?.success) {return { ok: false, code: result?.code, message: messageForClientCode(result ?? {}) }}
      return { ok: true, message: result.message ?? 'Cliente actualizado' }
    })
  }, [editMutation, runOnce])

  const busy = useMemo(
    () => statusLoading || deleteLoading || editLoading || createLoading,
    [statusLoading, deleteLoading, editLoading, createLoading]
  )

  return { create, setStatus, remove, edit, pendingId, busy, isPending: (cliId: string) => pendingId === cliId }
}
