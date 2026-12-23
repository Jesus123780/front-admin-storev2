'use client'

import { useMutation, useQuery } from '@apollo/client'
import { useDateFormat } from 'npm-pkg-hook'
import {
  AwesomeModal, Button, formatExactMoney, getGlobalStyle, InputHooks, StatusTag, Text
} from 'pkg-components'
import React, {
  useContext, useEffect, useId, useRef, useState
} from 'react'
import { createPortal } from 'react-dom'

import { useAccess } from '@/context/AccessContext'
import { Context } from '@/context/Context'

import {
 type InventoryLot, type InventoryLotsView, lotTitle, unitsText 
} from './origins'
import styles from './origins.module.css'
import {
 GET_INVENTORY_LOTS, HOLD_INVENTORY_LOT, WRITE_OFF_INVENTORY_LOT 
} from './queries'

interface StockOriginsProps {
  unitType?: 'PRODUCT' | 'EXTRA'
  unitId: string
  /** Cambia cuando la pantalla anfitriona mueve existencias. */
  refreshKey?: number
  /** Existencias que confirmó el servidor tras una merma; también se llama (sin cifra) al apartar o liberar. */
  onChanged?: (stock?: number) => void
}

type Action = { kind: 'HOLD' | 'WRITE_OFF', lot: InventoryLot }
interface MutationAnswer { success: boolean, message: string, code?: string | null, stock?: number | null, blockedQty?: number | null }

const COST_NOTE: Record<string, string> = { PENDING: 'falta la factura', UNKNOWN: 'sin costo registrado' }

/** De dónde vienen las unidades de un producto: propias, de proveedores o sin origen registrado. Suma siempre el total. */
export const StockOrigins = ({ unitType = 'PRODUCT', unitId, refreshKey = 0, onChanged }: StockOriginsProps): React.ReactElement | null => {
  const headingId = useId()
  const formatter = useDateFormat()
  const { canOperation } = useAccess()
  const [showEmpty, setShowEmpty] = useState(false)
  const [action, setAction] = useState<Action | null>(null)
  const { data, previousData, loading, error, refetch } = useQuery<{ inventoryLots: InventoryLotsView }>(GET_INVENTORY_LOTS, {
    variables: { unitType, unitId, includeEmpty: showEmpty },
    skip: !unitId,
    fetchPolicy: 'cache-and-network'
  })
  // La primera lectura la hace la consulta; después cuenta cualquier cambio, también llegar a 0 existencias.
  const seenKey = useRef(refreshKey)
  const trigger = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (seenKey.current === refreshKey) { return }
    seenKey.current = refreshKey
    if (unitId) { void refetch().catch(() => undefined) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey])

  const view = (data ?? previousData)?.inventoryLots
  // Servidor sin esta función o comercio sin la migración: la pantalla queda como estaba.
  if (!view) {
    if (!error || loading) { return null }
    return error.networkError
      ? (
        <div className={styles.notice} role='alert'>
          <Text as='p' size='sm'>No se pudo consultar de dónde vienen las unidades.</Text>
          <Button onClick={() => { void refetch().catch(() => undefined) }} type='button'>Reintentar</Button>
        </div>
        )
      : null
  }
  if (!view.ready || !view.managed) { return null }

  const groups = [
    { id: 'own', label: 'Preparadas por ti', units: view.own },
    { id: 'supplier', label: 'De proveedores', units: view.supplier },
    { id: 'other', label: 'De otro origen', units: view.other }
  ].filter(group => group.units > 0)
  const canHold = canOperation('holdInventoryLot')
  const canWriteOff = canOperation('adjustInventoryStock')
  const open = (kind: Action['kind'], lot: InventoryLot, button: HTMLElement): void => { trigger.current = button; setAction({ kind, lot }) }
  const close = (): void => { setAction(null); trigger.current?.focus() }
  // El diálogo abierto sigue lo último leído; una entrada que ya no aparece se agotó.
  const actionLot = action && (view.lots.find(lot => lot.id === action.lot.id) ?? { ...action.lot, qtyOnHand: 0, blockedQty: 0 })

  return (
    <section aria-labelledby={headingId} className={styles.root}>
      <div className={styles.header}>
        <Text as='h3' id={headingId} size='md' weight='bold'>De dónde vienen tus unidades</Text>
        <Text size='sm' weight='semibold'>{`${unitsText(view.onHand)} en total`}</Text>
      </div>
      {groups.length > 0 && (
        <>
          <div aria-hidden='true' className={styles.bar}>
            {groups.map(group => <span data-group={group.id} key={group.id} style={{ flexGrow: group.units }} />)}
          </div>
          <ul className={styles.groups}>
            {groups.map(group => (
              <li key={group.id}><span aria-hidden='true' className={styles.dot} data-group={group.id} /><strong>{group.units}</strong> {group.label.toLowerCase()}</li>
            ))}
          </ul>
        </>
      )}
      {(view.blocked > 0 || view.reserved > 0) && (
        <Text as='p' color='gray-dark' size='sm'>
          {[view.blocked > 0 && `${unitsText(view.blocked)} apartadas de la venta`, view.reserved > 0 && `${unitsText(view.reserved)} en cuentas abiertas`].filter(Boolean).join(' · ')}
        </Text>
      )}
      {view.lots.length === 0
        ? <Text as='p' color='gray-dark' size='sm'>Cuando registres una preparación o recibas una compra, verás aquí cada entrada.</Text>
        : (
          <ul className={styles.lots}>
            {view.lots.map(lot => (
              <li className={styles.lot} data-empty={lot.qtyOnHand === 0} key={lot.id}>
                <div className={styles.lotInfo}>
                  <Text breakWord size='sm' weight='semibold'>{lotTitle(lot)}</Text>
                  <Text breakWord color='gray-dark' size='xs'>
                    {[
                      lot.origin === 'LEGACY' ? 'Ya estaban antes de llevar el origen' : formatter.formatLongDate(lot.receivedAt, { fallback: 'Fecha no disponible' }),
                      lot.documentLabel, lot.lotCode && `Lote ${lot.lotCode}`, lot.expiresAt && `Vence ${formatter.formatLongDate(`${lot.expiresAt}T12:00:00`, { fallback: lot.expiresAt })}`
                    ].filter(Boolean).join(' · ')}
                  </Text>
                  {lot.costStatus && (
                    <Text color='gray-dark' size='xs'>
                      {lot.unitCost === null ? 'Sin costo registrado' : `Entró a ${formatExactMoney(lot.unitCost)} cada una${COST_NOTE[lot.costStatus] ? ` (${COST_NOTE[lot.costStatus]})` : ''}`}
                    </Text>
                  )}
                  {(lot.expired || lot.blockedQty > 0) && lot.qtyOnHand > 0 && (
                    <div className={styles.tags}>
                      {lot.expired && <StatusTag label='Vencido' size='sm' tone='failed' />}
                      {lot.blockedQty > 0 && <StatusTag label={`${lot.blockedQty} apartadas${lot.blockReason ? `: ${lot.blockReason}` : ''}`} size='sm' tone='review' />}
                    </div>
                  )}
                </div>
                <div className={styles.lotUnits}>
                  <Text size='md' weight='bold'>{lot.qtyOnHand}</Text>
                  <Text color='gray-dark' size='xs'>{`de ${lot.qtyInitial}`}</Text>
                </div>
                {lot.qtyOnHand > 0 && (canHold || canWriteOff) && (
                  <div className={styles.actions}>
                    {canHold && <button className={styles.link} onClick={event => open('HOLD', lot, event.currentTarget)} type='button'>{lot.blockedQty > 0 ? 'Cambiar apartadas' : 'Apartar de la venta'}</button>}
                    {canWriteOff && <button className={styles.link} onClick={event => open('WRITE_OFF', lot, event.currentTarget)} type='button'>Dar de baja</button>}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      {view.hasMore && <Text color='gray-dark' size='xs'>Se muestran las 100 entradas más antiguas con unidades.</Text>}
      <button aria-pressed={showEmpty} className={styles.link} onClick={() => setShowEmpty(current => !current)} type='button'>
        {showEmpty ? 'Ocultar las agotadas' : 'Ver también las agotadas'}
      </button>
      {action && actionLot && createPortal(
        <LotActionDialog
          action={{ ...action, lot: actionLot }}
          key={`${action.kind}-${action.lot.id}`}
          onClose={close}
          onDone={stock => { close(); void refetch().catch(() => undefined); onChanged?.(stock) }}
          onHand={view.onHand}
          onReread={async () => { await refetch().catch(() => undefined) }}
          unitId={unitId}
          unitType={unitType}
        />,
        // En <body>: puede abrirse dentro de otro diálogo y de su formulario.
        document.body
      )}
    </section>
  )
}

interface LotActionDialogProps {
  action: Action
  onHand: number
  unitType: string
  unitId: string
  onClose: () => void
  onDone: (stock?: number) => void
  /** Vuelve a leer las existencias sin cerrar el diálogo. */
  onReread: () => Promise<void>
}

/** Apartar (0 libera) o dar de baja unidades de un lote. Ambas peticiones llevan el total final: repetirlas no resta dos veces. */
const LotActionDialog = ({ action, onHand, unitType, unitId, onClose, onDone, onReread }: LotActionDialogProps): React.ReactElement => {
  const { lot, kind } = action
  const hold = kind === 'HOLD'
  const { sendNotification } = useContext(Context)
  const [holdLot, holding] = useMutation<{ holdInventoryLot: MutationAnswer }>(HOLD_INVENTORY_LOT)
  const [writeOff, writing] = useMutation<{ adjustInventoryStock: MutationAnswer }>(WRITE_OFF_INVENTORY_LOT)
  const [units, setUnits] = useState(String(hold ? lot.blockedQty || lot.qtyOnHand : lot.blockedQty || 1))
  const [typed, setTyped] = useState<{ releasing: boolean, text: string } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [rereading, setRereading] = useState(false)
  const saving = holding.loading || writing.loading || rereading
  const amount = /^\d+$/.test(units) ? Number(units) : NaN
  // Sin nada apartado, 0 no cambiaría nada.
  const min = hold && lot.blockedQty > 0 ? 0 : 1
  const validUnits = Number.isSafeInteger(amount) && amount >= min && amount <= lot.qtyOnHand
  const releasing = hold && validUnits && amount < lot.blockedQty
  // Por qué se apartaron no explica por qué vuelven a la venta: al reducir o quitar se pide un motivo nuevo, y lo escrito
  // para un sentido no se usa en el otro. Las que siguen apartadas conservan su motivo en el servidor.
  const ownReason = typed?.releasing === releasing ? typed.text : null
  const reason = ownReason ?? (releasing ? '' : lot.blockReason ?? '')
  const missingReason = reason.trim() === ''
  const showMissing = missingReason && (releasing || ownReason !== null)
  const valid = validUnits && !missingReason

  const submit = async (): Promise<void> => {
    if (saving || !valid) { return }
    setNotice(null)
    try {
      const answer = hold
        ? (await holdLot({ variables: { input: { lotId: lot.id, blockedQty: amount, expectedBlocked: lot.blockedQty, reason: reason.trim() } } })).data?.holdInventoryLot
        : (await writeOff({ variables: { input: { unitType, unitId, targetStock: onHand - amount, expectedStock: onHand, reason: reason.trim(), lotId: lot.id } } })).data?.adjustInventoryStock
      if (answer?.code === 'INVENTORY_STOCK_CHANGED' || answer?.code === 'INVENTORY_LOT_CHANGED') {
        // El total se calculó con existencias o apartadas viejas: se releen y la persona confirma de nuevo.
        setRereading(true)
        await onReread()
        setRereading(false)
        setNotice(answer.message)
        return
      }
      if (!answer?.success) {
        sendNotification({ title: 'No se pudo guardar', description: answer?.message ?? 'Vuelve a intentarlo.', backgroundColor: 'error' })
        return
      }
      sendNotification({ title: 'Listo', description: answer.message, backgroundColor: 'success' })
      onDone(answer.stock ?? undefined)
    } catch {
      // Sin respuesta no se sabe si quedó: se relee antes de permitir otro intento.
      sendNotification({ title: 'No sabemos si quedó guardado', description: 'Se perdió la conexión. Revisa las unidades antes de repetirlo.', backgroundColor: 'warning' })
      onDone()
    }
  }

  return (
    <AwesomeModal
      borderRadius='16px'
      btnCancel
      btnConfirm
      cancel='Cancelar'
      confirm={saving ? 'Guardando…' : hold ? 'Guardar' : 'Dar de baja'}
      customHeight='auto'
      confirmDisabled={!valid}
      disabled={saving}
      header
      hideOnConfirm={false}
      onCancel={onClose}
      onConfirm={() => { void submit() }}
      onHide={onClose}
      padding={0}
      preventClose={saving}
      show
      size='small'
      title={hold ? 'Apartar de la venta' : 'Dar de baja unidades'}
      zIndex={getGlobalStyle('--z-index-high')}
    >
      <div className={styles.dialog}>
        <Text as='p' size='sm'>{`${lotTitle(lot)} · quedan ${unitsText(lot.qtyOnHand)}`}</Text>
        <Text as='p' color='gray-dark' size='sm'>
          {hold ? 'Siguen en tu inventario, pero no se podrán vender.' + (min === 0 ? ' Escribe 0 para volver a venderlas.' : '') : 'Salen del inventario y se registran como pérdida. No se puede deshacer.'}
        </Text>
        {notice && <Text role='alert' size='sm' weight='semibold'>{notice}</Text>}
        <InputHooks
          error={units !== '' && !validUnits}
          errorMessage={units !== '' && !validUnits ? lot.qtyOnHand === 0 ? 'Ya no quedan unidades de esta entrada' : `Escribe un número entre ${min} y ${lot.qtyOnHand}` : undefined}
          inputMode='numeric'
          name='lot-units'
          onChange={event => setUnits(event.target.value.replace(/\D/g, ''))}
          title={hold ? 'Unidades apartadas' : 'Unidades a dar de baja'}
          value={units}
        />
        <InputHooks
          error={showMissing}
          errorMessage={showMissing ? (releasing ? 'Escribe por qué vuelven a la venta' : 'Escribe el motivo') : undefined}
          maxLength={300}
          name='lot-reason'
          onChange={event => setTyped({ releasing, text: event.target.value })}
          placeholder={releasing ? 'Ej. se revisaron y están bien' : 'Ej. se golpearon, vencidas'}
          title='Motivo'
          value={reason}
        />
      </div>
    </AwesomeModal>
  )
}
