'use client'

import {
 type ApolloClient, gql, useApolloClient, useMutation 
} from '@apollo/client'
import {
  AmountInput,
  AwesomeModal,
  formatNumber,
  getCurrencySymbol,
  getGlobalStyle,
  InputHooks,
  QuantityButton,
  RippleButton,
  Text,
  ToggleSwitch
} from 'pkg-components'
import React, {
 useContext, useEffect, useId, useState 
} from 'react'

import { CatalogGallery } from '../../../components/CatalogGallery'
import { Context } from '../../../context/Context'
import { StockOrigins } from '../origins/StockOrigins'
import { StockEntry } from '../stock-entry/StockEntry'
import styles from './ExtraEditDialog.module.css'

const EDIT_EXTRA_PRODUCT = gql`
  mutation EditExtraProductFoodsDialog(
    $exPid: ID
    $extraName: String
    $extraPrice: Float
    $manageStock: Boolean
    $stock: Int
  ) {
    editExtraProductFoods(
      exPid: $exPid
      extraName: $extraName
      extraPrice: $extraPrice
      manageStock: $manageStock
      stock: $stock
    ) {
      success
      message
    }
  }
`

/** Queries that list complements (form, product view, POS) refreshed after saving. */
const EXTRA_QUERIES = ['ExtProductFoodsAll', 'ExtraProductImages']

/** Current stock of the product's complements (no cache: it changes with every sale). */
export const EXTRA_STOCK = gql`
  query ExtraProductStock($pId: ID) {
    ExtProductFoodsAll(pId: $pId) {
      exPid
      manageStock
      stock
    }
  }
`

interface ExtraStockData {
  ExtProductFoodsAll: Array<{ exPid: string, manageStock?: boolean | null, stock?: number | string | null }> | null
}

/**
 * Stock read from the server right before saving: the mutation sends an absolute
 * stock and the server records `target - stock now` as the entry, so the target
 * must be built on the current stock (a sale may have happened meanwhile).
 */
export const fetchCurrentStock = async (
  client: Pick<ApolloClient<unknown>, 'query'>,
  pId: string | null | undefined,
  exPid: string
): Promise<number> => {
  if (!pId) {throw new Error('No se pudo leer el stock actual del complemento.')}
  const { data } = await client.query<ExtraStockData>({ query: EXTRA_STOCK, variables: { pId }, fetchPolicy: 'no-cache' })
  const row = data?.ExtProductFoodsAll?.find(item => String(item.exPid) === String(exPid))
  if (!row) {throw new Error('No se pudo leer el stock actual del complemento.')}
  return Math.max(0, Math.trunc(toNumber(row.stock)))
}

/**
 * Stock to send: the units are an entry added on top of the stock read right
 * before saving (also when stock control is being turned on: the server keeps the
 * stored stock as the base). Tells the user when that stock was not the one shown.
 */
export const stockEntry = (current: number, addUnits: number, shown: number): { stock: number, notice: string | null } => {
  const stock = current + addUnits
  return {
    stock,
    notice: current === shown
      ? null
      : `Stock actualizado a ${stock} (otra operación cambió el stock mientras editabas).`
  }
}

export interface EditableExtra {
  exPid: string
  extraName?: string | null
  extraPrice?: number | string | null
  manageStock?: boolean | null
  stock?: number | string | null
}

interface ExtraEditDialogProps {
  extra: EditableExtra | null
  /** Product of the complement: used to re-read the current stock before saving. */
  pId?: string | null
  onClose: () => void
  /** Called after saving or changing the images (e.g. to refresh thumbnails). */
  onSaved?: () => Promise<unknown> | void
}

interface MutationResult { success?: boolean | null, message?: string | null }

const toNumber = (value: unknown): number => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

/**
 * Edit dialog of a saved complement: image gallery (applied immediately),
 * name, price and stock control (applied on «Guardar cambios»). Stock can only be
 * increased here (an inventory entry recorded in the kardex); lowering it goes
 * through a sale or an inventory adjustment.
 */
export const ExtraEditDialog: React.FC<ExtraEditDialogProps> = ({
  extra,
  pId,
  onClose,
  onSaved
}) => {
  const uid = useId()
  const { sendNotification } = useContext(Context)
  const client = useApolloClient()
  const [editExtra] = useMutation<{ editExtraProductFoods: MutationResult | null }>(EDIT_EXTRA_PRODUCT)

  const [name, setName] = useState('')
  const [price, setPrice] = useState<string>('')
  const [manageStock, setManageStock] = useState(false)
  const [addUnits, setAddUnits] = useState(0)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  /** Stock re-read on save (shown instead of the one the dialog opened with). */
  const [latestStock, setLatestStock] = useState<number | null>(null)

  const persistedStock = latestStock ?? Math.max(0, Math.trunc(toNumber(extra?.stock)))
  const wasManaged = Boolean(extra?.manageStock)

  // Reset the form whenever another complement is opened.
  useEffect(() => {
    if (!extra) {return}
    setName(extra.extraName ?? '')
    setPrice(extra.extraPrice === null || extra.extraPrice === undefined ? '' : String(extra.extraPrice))
    setManageStock(Boolean(extra.manageStock))
    setAddUnits(0)
    setLatestStock(null)
    setError('')
  }, [extra])

  if (!extra) {return null}

  // Entries only, also when turning stock control on (the stored stock is the base).
  const resultingStock = persistedStock + addUnits

  const save = async () => {
    const extraName = name.trim().replace(/\s+/g, ' ')
    const extraPrice = toNumber(price)
    if (extraName.length < 1) {
      setError('El nombre es obligatorio.')
      return
    }
    if (extraPrice < 0) {
      setError('El precio no puede ser negativo.')
      return
    }
    // Con unidades de antes basta: exigir más obligaría a inventar una entrada.
    if (manageStock && !wasManaged && resultingStock < 1) {
      setError('Indica cuántas unidades hay disponibles para empezar a controlar el stock.')
      return
    }

    setSaving(true)
    setError('')
    try {
      // Entries only: add the units to the stock as it is now, not as it was when opened.
      let entry: ReturnType<typeof stockEntry> = { stock: resultingStock, notice: null }
      if (manageStock) {
        const current = await fetchCurrentStock(client, pId, extra.exPid)
        setLatestStock(current)
        entry = stockEntry(current, addUnits, persistedStock)
      }
      const { data } = await editExtra({
        variables: {
          exPid: extra.exPid,
          extraName,
          extraPrice,
          manageStock,
          ...(manageStock ? { stock: entry.stock } : {})
        }
      })
      const result = data?.editExtraProductFoods
      if (!result?.success) {throw new Error(result?.message || 'El servidor no confirmó los cambios.')}

      await client.refetchQueries({ include: EXTRA_QUERIES }).catch(() => undefined)
      await onSaved?.()
      sendNotification({
        title: 'Complemento actualizado',
        description: entry.notice ? `«${extraName}» se guardó. ${entry.notice}` : `«${extraName}» se guardó correctamente.`,
        backgroundColor: 'success'
      })
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudieron guardar los cambios.')
    } finally {
      setSaving(false)
    }
  }

  // Una entrada, una merma o apartar unidades se registran al momento: solo queda refrescar lo que se ve.
  const stockChanged = (stock?: number): void => {
    if (stock !== undefined) {setLatestStock(stock)}
    void client.refetchQueries({ include: [...EXTRA_QUERIES, 'inventoryEntryContext'] }).catch(() => undefined)
    void onSaved?.()
  }

  return (
    <>
      <AwesomeModal
        title='Editar complemento'
        show={Boolean(extra)}
        onHide={() => { if (!saving) {onClose()} }}
        onCancel={() => { if (!saving) {onClose()} }}
        footer={false}
        header
        size='medium'
        customHeight='min-content'
        padding='var(--spacing-2xl)'
        zIndex={getGlobalStyle('--z-index-99999')}
      >
        <form
          className={styles.form}
          aria-busy={saving}
          onSubmit={event => {
            event.preventDefault()
            void save()
          }}
        >
          <CatalogGallery
            entityType='EXTRA'
            entityId={extra.exPid}
            itemName={name}
            title='Imágenes del complemento'
            disabled={saving}
            onChange={() => {
              void client.refetchQueries({ include: EXTRA_QUERIES }).catch(() => undefined)
              void onSaved?.()
            }}
          />

          <div className={styles.fields}>
            <InputHooks
              name='extraName'
              title='Nombre*'
              value={name}
              range={{ min: 0, max: 180 }}
              autoComplete='off'
              disabled={saving}
              onChange={event => { setName(event.target.value); setError('') }}
            />

            <AmountInput
              allowDecimals={true}
              decimalsLimit={2}
              label='Precio*'
              name={`${uid}-price`}
              defaultValue={price}
              disabled={saving}
              onValueChange={(value?: string | number) => { setPrice(value === undefined ? '' : String(value)); setError('') }}
              placeholder='0'
              prefix={getCurrencySymbol()}
            />
          </div>

          <section className={styles.stock} aria-label='Inventario del complemento'>
            <ToggleSwitch
              checked={manageStock}
              id={`${uid}-manage-stock`}
              name='manageStock'
              label='Controlar disponibilidad por stock'
              disabled={saving}
              onChange={() => {
                setManageStock(current => !current)
                setAddUnits(0)
                setError('')
              }}
              successColor='green'
            />

            {/* Ya controlado: cada entrada dice de dónde sale y se registra al momento, aparte de «Guardar cambios». */}
            {manageStock && wasManaged && (
              <>
                <StockEntry
                  disabled={saving}
                  name={name || (extra.extraName ?? '')}
                  onApplied={stockChanged}
                  unitId={extra.exPid}
                  unitType='EXTRA'
                />
                <StockOrigins onChanged={stockChanged} refreshKey={persistedStock} unitId={extra.exPid} unitType='EXTRA' />
              </>
            )}

            {manageStock && !wasManaged && (
              <div className={styles.stockBody}>
                <div className={styles.stockRow}>
                  <div>
                    <span className={styles.label}>Agregar unidades</span>
                    <QuantityButton
                      handleDecrement={() => setAddUnits(units => Math.max(0, units - 1))}
                      handleIncrement={() => setAddUnits(units => units + 1)}
                      showNegativeButton={addUnits <= 0}
                      quantity={addUnits}
                    />
                  </div>
                  <dl className={styles.stockSummary}>
                    <div>
                      <dt>Stock actual</dt>
                      <dd>{formatNumber(persistedStock)}</dd>
                    </div>
                    <div>
                      <dt>Quedará</dt>
                      <dd className={styles.stockResult}>{formatNumber(resultingStock)}</dd>
                    </div>
                  </dl>
                </div>
                <Text as='p' size='xs' color='var(--color-text-gray-light)'>
                  Las unidades se registran como entrada de inventario. Para disminuir el stock usa una venta o un ajuste de inventario.
                </Text>
              </div>
            )}
          </section>

          {error && (
            <p className={styles.error} role='alert'>{error}</p>
          )}

          <div className={styles.actions}>
            <button type='button' className={styles.secondary} disabled={saving} onClick={onClose}>
              Cancelar
            </button>
            <div className={styles.submit}>
              <RippleButton type='submit' loading={saving}>
                Guardar cambios
              </RippleButton>
            </div>
          </div>
        </form>
      </AwesomeModal>

    </>
  )
}
