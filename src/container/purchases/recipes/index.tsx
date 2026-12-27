'use client'

import Link from 'next/link'
import {
  useInventoryValuations, useProductRecipe, useProductRecipeMutations, useProductsFood
} from 'npm-pkg-hook'
import {
  AwesomeModal,
  Button,
  EmptyData,
  getGlobalStyle,
  InputHooks,
  NewSelect,
  NumberFormat,
  Section,
  Table,
  TableCell,
  type TableTitleColumn,
  Text
} from 'pkg-components'
import { measureUnitInfo } from 'pkg-components/utils/measureUnit'
import {
  type CSSProperties,
  useContext,
  useEffect,
  useMemo,
  useState
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import { PurchaseGuide } from '../components/PurchaseGuide'
import { lineCostMinor } from './recipe-cost'
import styles from './recipes.module.css'
import { useUsesRecipes } from './useUsesRecipes'

type Product = { pId: string, pName: string, manageStock?: boolean | null, measureUnit?: string | null }
type Draft = { ingredientId: string, qty: string }

const ingredientColumns: TableTitleColumn[] = [
  { id: 'ingredient', key: 'ingredientName', name: 'Insumo', width: '1.6fr', minWidth: 180, sortable: false, draggable: false },
  { id: 'quantity', key: 'qty', name: 'Cantidad por plato', width: '.8fr', minWidth: 130, justify: 'flex-end', sortable: false, draggable: false },
  { id: 'unitCost', key: 'unitCost', name: 'Costo por unidad', width: '.9fr', minWidth: 120, justify: 'flex-end', sortable: false, draggable: false },
  { id: 'lineCost', key: 'cost', name: 'Costo en el plato', width: '.9fr', minWidth: 130, justify: 'flex-end', sortable: false, draggable: false },
  { id: 'actions', key: 'actions', name: '', width: '96px', minWidth: 96, justify: 'flex-end', sortable: false, draggable: false, resizable: false }
]

/** Límites del servidor (`validateRecipeLines`). */
const MAX_LINES = 50
const MAX_QTY = 1_000_000
const validQty = (qty: string) => Number.isSafeInteger(Number(qty)) && Number(qty) > 0 && Number(qty) <= MAX_QTY

const selectStyle = { '--ns-height': '44px' } as CSSProperties
const cellSelect = { '--ns-height': '40px' } as CSSProperties

const NETWORK_FAILURE = { success: false, message: 'No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.' }
const fromMinor = (minor: bigint): string => `${minor / BigInt(100)}.${String(minor % BigInt(100)).padStart(2, '0')}`

/** Recetas versionadas (F13): el plato con receta no controla stock; la venta descuenta y costea sus insumos. */
const RecipesWorkspace = () => {
  const { sendNotification } = useContext(Context)
  const { canOperation } = useAccess()
  const [removing, setRemoving] = useState(false)
  const canEdit = canOperation('saveProductRecipe')
  const [plateSearch, setPlateSearch] = useState('')
  const [ingredientSearch, setIngredientSearch] = useState('')
  const [plates, plateState] = useProductsFood({ search: plateSearch.trim() || null, max: 50, callback: () => undefined })
  const [ingredientList, ingredientState] = useProductsFood({ search: ingredientSearch.trim() || null, max: 50, callback: () => undefined })
  const [plateId, setPlateId] = useState<string | null>(null)
  const [plateCache, setPlateCache] = useState<Product | null>(null)
  const { recipe, loading, error: recipeError } = useProductRecipe(plateId)
  const { saveProductRecipe, removeProductRecipe, saving } = useProductRecipeMutations()
  const [draft, setDraft] = useState<Draft[]>([])
  const [names, setNames] = useState<Record<string, string>>({})

  useEffect(() => {
    setDraft(recipe ? recipe.lines.map(line => ({ ingredientId: line.ingredientId, qty: String(line.qty) })) : [])
    if (recipe) {setNames(current => ({ ...current, ...Object.fromEntries(recipe.lines.map(line => [line.ingredientId, line.ingredientName])) }))}
  }, [recipe, plateId])

  const plateOptions = plates as Product[]
  const plate = plateOptions.find(product => product.pId === plateId) ?? (plateCache?.pId === plateId ? plateCache : null)
  const ingredients = (ingredientList as Product[]).filter(product => product.pId !== plateId && product.manageStock !== false)
  const usedIds = draft.map(line => line.ingredientId).filter(Boolean)
  const valuationUnits = useMemo(() => [...new Set(usedIds)].map(unitId => ({ unitType: 'PRODUCT' as const, unitId })), [usedIds.join('|')]) // eslint-disable-line react-hooks/exhaustive-deps
  const valuations = useInventoryValuations(valuationUnits, !canOperation('inventoryValuations', 'QUERY'))
  const valuationOf = useMemo(() => new Map(valuations.items.map(item => [item.unitId, item])), [valuations.items])

  const rows = draft.map((line, index) => {
    const valuation = line.ingredientId ? valuationOf.get(line.ingredientId) ?? null : null
    const average = valuation?.averageCost ?? null
    // Mismo cálculo que el servidor: valor × cantidad ÷ existencias, redondeado al centavo (no promedio redondeado × cantidad).
    const costMinor = valuation ? lineCostMinor(valuation.value, valuation.qtyOnHand, Number(line.qty)) : null
    return { id: `${line.ingredientId || 'new'}-${index}`, index, ...line, name: names[line.ingredientId] ?? '', average, costMinor }
  })
  const configured = rows.filter(row => row.ingredientId && Number(row.qty) > 0)
  const estimatedMinor = configured.reduce((sum, row) => sum + (row.costMinor ?? BigInt(0)), BigInt(0))
  const missingCost = configured.filter(row => row.costMinor === null)
  const duplicate = usedIds.length !== new Set(usedIds).size
  const stockControlled = plate ? plate.manageStock !== false : false
  const canChangeIngredients = canEdit && Boolean(plate) && !stockControlled
  const dirty = JSON.stringify(draft) !== JSON.stringify(recipe ? recipe.lines.map(line => ({ ingredientId: line.ingredientId, qty: String(line.qty) })) : [])
  const canSave = canChangeIngredients && dirty && !duplicate && draft.length > 0 && draft.length <= MAX_LINES && draft.every(line => line.ingredientId && validQty(line.qty))
  const saveBlocker = !canChangeIngredients ? null
    : draft.length === 0 ? 'Agrega al menos un insumo.'
      : duplicate ? 'Hay un insumo repetido: súmale la cantidad en una sola fila.'
        : draft.some(line => !line.ingredientId) ? 'Elige el insumo de cada fila.'
          : draft.some(line => !validQty(line.qty)) ? `Escribe la cantidad de cada insumo: un número entero entre 1 y ${MAX_QTY.toLocaleString('es-CO')}.`
            : !dirty ? 'No hay cambios por guardar.' : null

  const notify = (result: { success: boolean, message: string | null } | undefined, ok: string) => sendNotification({
    title: result?.success ? ok : 'No se pudo guardar',
    description: result?.success ? 'Las ventas anteriores conservan su costo.' : (result?.message ?? 'Error inesperado'),
    backgroundColor: result?.success ? 'success' : 'error'
  })

  const save = async () => {
    if (!plateId || !canSave) {return}
    notify(await saveProductRecipe(plateId, draft.map(line => ({ ingredientId: line.ingredientId, qty: Number(line.qty) })), recipe?.version ?? 0).catch(() => NETWORK_FAILURE), 'Receta guardada')
  }
  const updateLine = (index: number, patch: Partial<Draft>) => setDraft(current => current.map((item, i) => (i === index ? { ...item, ...patch } : item)))

  return (
    <section className={styles.page}>
      <PurchaseGuide current='recipes' />

      <ol className={styles.flow}>
        <li className={styles.stepCard} data-done={Boolean(plate)}>
          <span aria-hidden='true' className={styles.stepBadge}>1</span>
          <div className={styles.stepBody}>
            <Text as='h2' size='md' weight='bold'>Elige el plato</Text>
            <NewSelect<Product>
              autoSelectDefault={false}
              emptyMessage='Ningún producto coincide'
              filterOption={() => true}
              getOptionLabel={product => product.pName}
              getOptionValue={product => product.pId}
              loading={plateState.loading}
              name='recipe-plate'
              onSearch={setPlateSearch}
              onValueChange={(value, option) => { setPlateId(value ? String(value) : null); setPlateCache(option ?? null) }}
              options={plateOptions}
              placeholder='Escribe el nombre del plato, por ejemplo «Hamburguesa»'
              style={selectStyle}
              title='Plato'
              value={plateId ?? ''}
            />
            {plate && (
              stockControlled
                ? (
                  <div className={styles.warning} role='status'>
                    <strong>Este producto cuenta sus propias unidades en el inventario.</strong>
                    <span>
                      Para usar receta, desactiva su control de inventario: así, al venderlo, se descuentan sus insumos en lugar del producto.
                    </span>
                    <Link className={styles.link} href={`/products/edit?pId=${encodeURIComponent(plate.pId)}`}>Abrir el producto para cambiarlo →</Link>
                  </div>
                )
                : <Text color='gray-dark' size='sm'>Listo: este plato no cuenta unidades propias, se descontarán sus insumos al venderlo.</Text>
            )}
          </div>
        </li>

        <li className={styles.stepCard} data-disabled={!plate || stockControlled}>
          <span aria-hidden='true' className={styles.stepBadge}>2</span>
          <div className={styles.stepBody}>
            <div className={styles.stepHead}>
              <Text as='h2' size='md' weight='bold'>Agrega sus insumos</Text>
              {recipe && <span className={styles.version}>Versión {recipe.version} guardada</span>}
            </div>
            <Text color='gray-dark' size='sm'>
              La cantidad es por cada plato vendido y en la misma unidad en que cuentas el insumo en tu inventario (gramos, mililitros o unidades). Solo números enteros.
            </Text>
            {recipeError && <p className={styles.error} role='alert'>{recipeError.message}</p>}
            {plateId && loading && <Text color='gray-dark' role='status'>Cargando receta…</Text>}
            {plateId && !loading && (rows.length > 0
              ? (
                <Table
                  className={styles.table}
                  data={rows}
                  enableColumnFormatting={false}
                  renderBody={(data: typeof rows, titles: TableTitleColumn[]) => data.map((row, rowIndex) => (
                    <Section className={styles.row} columnWidth={titles} key={row.id}>
                      <TableCell className={styles.cell} row={rowIndex} col={0}>
                        <NewSelect<Product>
                          ariaLabel={`Insumo ${row.index + 1}`}
                          autoSelectDefault={false}
                          disabled={!canChangeIngredients || saving}
                          emptyMessage='Ningún insumo coincide'
                          filterOption={() => true}
                          getOptionLabel={product => { const unit = measureUnitInfo(product.measureUnit); return unit ? `${product.pName} (${unit.short})` : product.pName }}
                          getOptionValue={product => product.pId}
                          loading={ingredientState.loading}
                          name={`recipe-ingredient-${row.index}`}
                          onSearch={setIngredientSearch}
                          onValueChange={(value, option) => {
                            updateLine(row.index, { ingredientId: String(value ?? '') })
                            if (option) {setNames(current => ({ ...current, [option.pId]: option.pName }))}
                          }}
                          options={row.ingredientId && !ingredients.some(product => product.pId === row.ingredientId) ? [...ingredients, { pId: row.ingredientId, pName: row.name || 'Insumo' }] : ingredients}
                          placeholder='Busca el insumo'
                          style={cellSelect}
                          value={row.ingredientId}
                        />
                      </TableCell>
                      <TableCell className={styles.cell} row={rowIndex} col={1}>
                        <InputHooks aria-label={`Cantidad del insumo ${row.index + 1}`} disabled={!canChangeIngredients || saving} inputMode='numeric' name={`ingredient-qty-${row.index}`} onChange={event => updateLine(row.index, { qty: event.target.value.replace(/\D/g, '') })} placeholder='Ej. 150' value={row.qty} />
                      </TableCell>
                      <TableCell row={rowIndex} col={2}><span className={styles.number}>{row.average === null ? <span className={styles.muted}>{row.ingredientId ? 'Sin costo' : '—'}</span> : <NumberFormat value={row.average} />}</span></TableCell>
                      <TableCell row={rowIndex} col={3}><span className={styles.number}>{row.costMinor === null ? '—' : <NumberFormat value={fromMinor(row.costMinor)} />}</span></TableCell>
                      <TableCell row={rowIndex} col={4}>
                        {canChangeIngredients && <button aria-label={`Quitar insumo ${row.index + 1}`} className={styles.textButton} disabled={saving} onClick={() => setDraft(current => current.filter((_, index) => index !== row.index))} type='button'>Quitar</button>}
                      </TableCell>
                    </Section>
                  ))}
                  titles={ingredientColumns}
                />
              )
              : (
                <EmptyData
                  description={!plate ? 'Primero elige el plato.' : stockControlled ? 'Desactiva el control de inventario del plato para agregar insumos.' : canEdit ? 'Pulsa «Agregar insumo» para empezar.' : 'Este plato todavía no tiene insumos.'}
                  height={140}
                  title={plate ? 'Receta sin insumos' : 'Sin plato elegido'}
                  variant='empty'
                  width={200}
                />
              ))}
            {canChangeIngredients && (
              <button className={styles.addButton} disabled={saving || draft.length >= MAX_LINES} onClick={() => setDraft(current => [...current, { ingredientId: '', qty: '' }])} type='button'>{draft.length >= MAX_LINES ? `Máximo ${MAX_LINES} insumos` : '+ Agregar insumo'}</button>
            )}
          </div>
        </li>

        <li className={styles.stepCard} data-disabled={!canChangeIngredients}>
          <span aria-hidden='true' className={styles.stepBadge}>3</span>
          <div className={styles.stepBody}>
            <Text as='h2' size='md' weight='bold'>Revisa el costo y guarda</Text>
            <dl className={styles.costSummary}>
              <div>
                <dt>Costo estimado por plato</dt>
                <dd>{configured.length === 0 ? '—' : <NumberFormat value={fromMinor(estimatedMinor)} />}</dd>
              </div>
              <div>
                <dt>Insumos</dt>
                <dd>{configured.length}</dd>
              </div>
            </dl>
            {missingCost.length > 0 && (
              <p className={styles.warningText}>
                {missingCost.length === 1 ? '1 insumo no tiene costo' : `${missingCost.length} insumos no tienen costo`}: el costo del plato queda incompleto.{' '}
                <Link className={styles.link} href='/purchases/valuation'>Registrar su costo en Valoración →</Link>
              </p>
            )}
            <Text color='gray-dark' size='sm'>Se calcula con el costo promedio actual de cada insumo y cambia con cada compra. Guardar crea una nueva versión: las ventas anteriores conservan su costo.</Text>
            {saveBlocker && plate && !stockControlled && <Text color='gray-dark' role='status' size='sm'>{saveBlocker}</Text>}
            {canEdit && plate && (
              <div className={styles.actions}>
                {recipe && <Button disabled={saving} onClick={() => { setRemoving(true) }} type='button'>Quitar receta</Button>}
                <Button disabled={saving || !canSave} onClick={() => { void save() }} primary type='button'>{saving ? 'Guardando…' : recipe ? 'Guardar nueva versión' : 'Guardar receta'}</Button>
              </div>
            )}
            {!canEdit && <Text color='gray-dark' size='sm'>Puedes consultar las recetas, pero no tienes permiso para cambiarlas.</Text>}
          </div>
        </li>
      </ol>
      <AwesomeModal
        btnConfirm
        cancel='Conservar la receta'
        confirm='Quitar receta'
        customHeight='auto'
        footer
        header={false}
        onCancel={() => { setRemoving(false) }}
        onConfirm={() => {
          setRemoving(false)
          if (plate) {void removeProductRecipe(plate.pId, recipe?.version ?? 0).catch(() => NETWORK_FAILURE).then(result => notify(result, 'Receta quitada'))}
        }}
        onHide={() => { setRemoving(false) }}
        padding='24px'
        question={false}
        show={removing}
        size='small'
        zIndex={getGlobalStyle('--z-index-high')}
      >
        <div aria-labelledby='remove-recipe-title' role='alertdialog'>
          <Text as='h2' id='remove-recipe-title' size='xl' weight='bold'>{`¿Quitar la receta de ${plate?.pName ?? 'este plato'}?`}</Text>
          <Text as='p' color='gray-dark' size='sm'>El plato se seguirá vendiendo, pero ya no descontará sus insumos ni tendrá costo. Las ventas anteriores conservan el suyo.</Text>
        </div>
      </AwesomeModal>
      {plateState.error && <p className={styles.error} role='alert'>{plateState.error.message}</p>}
    </section>
  )
}

/** Avisa que el comercio configuró «sin recetas» y dónde cambiarlo. */
const RecipesDisabled = ({ canConfigure }: { canConfigure: boolean }) => (
  <section className={styles.page}>
    <PurchaseGuide current='recipes' />
    <EmptyData
      description={canConfigure
        ? 'Tu comercio está configurado para trabajar sin recetas. Si ahora tus platos descuentan insumos, actívalas en la configuración inicial.'
        : 'Tu comercio está configurado para trabajar sin recetas. Pide a un administrador que las active en la configuración inicial.'}
      height={140}
      title='No tienes recetas configuradas'
      variant='empty'
      width={200}
    />
    {canConfigure && <Link className={styles.textButton} href='/setup#recetas'>Cambiar en la configuración inicial (/setup)</Link>}
  </section>
)

export const RecipesView = () => {
  const { usesRecipes } = useUsesRecipes()
  const { canAny, ready } = useAccess()
  if (usesRecipes === false) {return <RecipesDisabled canConfigure={ready && canAny(['settings'], 'update')} />}
  return <RecipesWorkspace />
}
