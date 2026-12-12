'use client'

import {
 useProductRecipe, useProductRecipeMutations, useProductsFood 
} from 'npm-pkg-hook'
import {
  Button,
  EmptyData,
  InputHooks,
  NewSelect,
  NumberFormat,
  Section,
  Table,
  TableCell,
  type TableTitleColumn,
  Text
} from 'pkg-components'
import {
  useContext,
  useEffect,
  useMemo,
  useState
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import styles from '../styles.module.css'

type Product = { pId: string, pName: string, manageStock?: boolean | null }
type Draft = { ingredientId: string, qty: string }

const ingredientColumns: TableTitleColumn[] = [
  { id: 'ingredient', key: 'ingredientName', name: 'Insumo', width: '1.5fr', minWidth: 160, sortable: true },
  { id: 'quantity', key: 'qty', name: 'Cantidad', width: '.7fr', minWidth: 110, justify: 'flex-end', sortable: true, dataType: 'number' },
  { id: 'unitCost', key: 'unitCost', name: 'Costo unitario', width: '.9fr', minWidth: 120, justify: 'flex-end', sortable: true, dataType: 'number' },
  { id: 'lineCost', key: 'cost', name: 'Costo', width: '.9fr', minWidth: 120, justify: 'flex-end', sortable: true, dataType: 'number' },
  { id: 'actions', key: 'actions', name: 'Acciones', width: '.7fr', minWidth: 100, justify: 'flex-end', sortable: false, draggable: false }
]

/** Recetas versionadas (F13): el plato con receta no controla stock; la venta descuenta y costea sus insumos. */
export const RecipesView = () => {
  const { sendNotification } = useContext(Context)
  const { canOperation } = useAccess()
  const [search, setSearch] = useState('')
  const [products, productState] = useProductsFood({ search: search.trim() || null, max: 100, callback: () => undefined })
  const list = products as Product[]
  const [plateId, setPlateId] = useState<string | null>(null)
  const { recipe, loading, error: recipeError } = useProductRecipe(plateId)
  const { saveProductRecipe, removeProductRecipe, saving } = useProductRecipeMutations()
  const [draft, setDraft] = useState<Draft[]>([])
  const canEdit = canOperation('saveProductRecipe')

  useEffect(() => {
    setDraft(recipe ? recipe.lines.map(line => ({ ingredientId: line.ingredientId, qty: String(line.qty) })) : [])
  }, [recipe, plateId])

  const plate = list.find(product => product.pId === plateId)
  const ingredients = list.filter(product => product.pId !== plateId && product.manageStock !== false)
  const rows = useMemo(() => draft.map((line, index) => {
    const saved = recipe?.lines.find(item => item.ingredientId === line.ingredientId && String(item.qty) === line.qty)
    return {
      id: `${line.ingredientId || 'new'}-${index}`,
      index,
      ingredientId: line.ingredientId,
      ingredientName: ingredients.find(product => product.pId === line.ingredientId)?.pName ?? saved?.ingredientName ?? '',
      qty: line.qty,
      unitCost: saved?.unitCost ?? null,
      cost: saved?.cost ?? null
    }
  }), [draft, recipe, ingredients])
  const canChangeIngredients = canEdit && plate?.manageStock === false
  const canSave = canChangeIngredients && draft.length > 0 && draft.every(line => line.ingredientId && Number.isSafeInteger(Number(line.qty)) && Number(line.qty) > 0)

  const notify = (result: { success: boolean, message: string | null } | undefined, ok: string) => sendNotification({
    title: result?.success ? ok : 'No se pudo guardar',
    description: result?.success ? 'Las ventas anteriores conservan su costo.' : (result?.message ?? 'Error inesperado'),
    backgroundColor: result?.success ? 'success' : 'error'
  })

  const save = async () => {
    if (!plateId || !canSave) {return}
    notify(await saveProductRecipe(plateId, draft.filter(line => line.ingredientId).map(line => ({ ingredientId: line.ingredientId, qty: Number(line.qty) }))), 'Receta guardada')
  }

  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <div>
          <Text as='h1' size='xl' weight='bold'>Recetas</Text>
          <Text color='gray-dark'>Al vender el plato se descuentan sus insumos del inventario y su costo pasa al costo de ventas. Usa cantidades enteras: gramos, mililitros o unidades.</Text>
        </div>
      </header>
      <InputHooks name='recipeSearch' onChange={event => setSearch(event.target.value)} title='Buscar producto' value={search} />
      <NewSelect<Product> autoSelectDefault={false} getOptionLabel={product => product.pName} getOptionValue={product => product.pId} name='recipe-plate' onValueChange={value => setPlateId(value ? String(value) : null)} options={list} title='Plato' value={plateId ?? ''} />
      {plate && plate.manageStock !== false && (
        <Text color='gray-dark'>Este producto controla inventario. Para usar receta, desactiva su control de inventario: se descontarán sus insumos.</Text>
      )}
      {productState.error && <p className={styles.error} role='alert'>{productState.error.message}</p>}
      {recipeError && <p className={styles.error} role='alert'>{recipeError.message}</p>}
      {plateId && loading && <Text color='gray-dark'>Cargando receta…</Text>}
      {plateId && !loading && (
        <>
          <Text size='sm'>{recipe ? <>Versión {recipe.version} · costo estimado {recipe.complete ? <NumberFormat value={recipe.cost} /> : 'incompleto (insumos sin costo)'}</> : 'Sin receta'}</Text>
          {rows.length > 0 ? <Table
            titles={ingredientColumns}
            data={rows}
            enableKeyboardNav
            enableColumnResize
            enableColumnDrag
            columnStorageKey='venty.purchases.recipes.ingredients.table.v1'
            renderBody={(data: typeof rows, titles: TableTitleColumn[]) => data.map((row, rowIndex) => (
              <Section key={row.id} columnWidth={titles}>
                <TableCell row={rowIndex} col={0}>
                  <NewSelect<Product>
                    autoSelectDefault={false}
                    disabled={!canChangeIngredients}
                    getOptionLabel={product => product.pName}
                    getOptionValue={product => product.pId}
                    name={`recipe-ingredient-${row.index}`}
                    onValueChange={value => setDraft(current => current.map((item, index) => (index === row.index ? { ...item, ingredientId: String(value ?? '') } : item)))}
                    options={row.ingredientId && !ingredients.some(product => product.pId === row.ingredientId) ? [...ingredients, { pId: row.ingredientId, pName: row.ingredientName || 'Insumo' }] : ingredients}
                    title={`Insumo ${row.index + 1}`}
                    value={row.ingredientId}
                  />
                </TableCell>
                <TableCell row={rowIndex} col={1}>
                  <InputHooks aria-label={`Cantidad ${row.index + 1}`} disabled={!canChangeIngredients} name={`ingredient-qty-${row.index}`} onChange={event => setDraft(current => current.map((item, index) => (index === row.index ? { ...item, qty: event.target.value.replace(/\D/g, '') } : item)))} range={{ min: 1, max: 1000000000 }} type='number' value={row.qty} />
                </TableCell>
                <TableCell row={rowIndex} col={2}><NumberFormat value={row.unitCost} /></TableCell>
                <TableCell row={rowIndex} col={3}><NumberFormat value={row.cost} /></TableCell>
                <TableCell row={rowIndex} col={4}>{canChangeIngredients && <Button disabled={saving} onClick={() => setDraft(current => current.filter((_, index) => index !== row.index))}>Quitar</Button>}</TableCell>
              </Section>
            ))}
          /> : <EmptyData description={canEdit ? 'Agrega los insumos y cantidades que componen este plato.' : 'Este plato todavía no tiene insumos configurados.'} height={180} title='Receta sin insumos' variant='empty' width={240} />}
          {canEdit && (
            <div className={styles.header}>
              <Button disabled={!canChangeIngredients || saving} onClick={() => setDraft(current => [...current, { ingredientId: '', qty: '' }])}>Agregar insumo</Button>
              {recipe && <Button disabled={saving} onClick={() => { void removeProductRecipe(plateId).then(result => notify(result, 'Receta quitada')) }}>Quitar receta</Button>}
              <Button disabled={saving || !canSave} onClick={() => { void save() }} primary>Guardar versión</Button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
