'use client'

import {
 useProductRecipe, useProductRecipeMutations, useProductsFood 
} from 'npm-pkg-hook'
import {
 Button, InputHooks, Text 
} from 'pkg-components'
import {
 useContext, useEffect, useState 
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import styles from '../styles.module.css'

type Product = { pId: string, pName: string, manageStock?: boolean | null }
type Draft = { ingredientId: string, qty: string }

const money = (value: string | null) => (value === null ? '—' : `$ ${Number(value).toLocaleString('es-CO', { maximumFractionDigits: 2 })}`)

/** Recetas versionadas (F13): el plato con receta no controla stock; la venta descuenta y costea sus insumos. */
export const RecipesView = () => {
  const { sendNotification } = useContext(Context)
  const { canOperation } = useAccess()
  const [search, setSearch] = useState('')
  const [products] = useProductsFood({ search: search.trim() || null, max: 100, callback: () => undefined })
  const list = products as Product[]
  const [plateId, setPlateId] = useState<string | null>(null)
  const { recipe, loading } = useProductRecipe(plateId)
  const { saveProductRecipe, removeProductRecipe, saving } = useProductRecipeMutations()
  const [draft, setDraft] = useState<Draft[]>([])
  const canEdit = canOperation('saveProductRecipe')

  useEffect(() => {
    setDraft(recipe ? recipe.lines.map(line => ({ ingredientId: line.ingredientId, qty: String(line.qty) })) : [])
  }, [recipe, plateId])

  const plate = list.find(product => product.pId === plateId)
  const ingredients = list.filter(product => product.pId !== plateId && product.manageStock !== false)

  const notify = (result: { success: boolean, message: string | null } | undefined, ok: string) => sendNotification({
    title: result?.success ? ok : 'No se pudo guardar',
    description: result?.success ? 'Las ventas anteriores conservan su costo.' : (result?.message ?? 'Error inesperado'),
    backgroundColor: result?.success ? 'success' : 'error'
  })

  const save = async () => {
    if (!plateId) {return}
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
      <label>
        <Text>Plato</Text>
        <select aria-label='Plato' onChange={event => setPlateId(event.target.value || null)} value={plateId ?? ''}>
          <option value=''>Selecciona un plato</option>
          {list.map(product => <option key={product.pId} value={product.pId}>{product.pName}</option>)}
        </select>
      </label>
      {plate && plate.manageStock !== false && (
        <Text color='gray-dark'>Este producto controla inventario. Para usar receta, desactiva su control de inventario: se descontarán sus insumos.</Text>
      )}
      {plateId && !loading && (
        <>
          <Text size='sm'>{recipe ? `Versión ${recipe.version} · costo estimado ${recipe.complete ? money(recipe.cost) : 'incompleto (insumos sin costo)'}` : 'Sin receta'}</Text>
          <table className={styles.table}>
            <thead><tr><th>Insumo</th><th>Cantidad</th><th>Costo unitario</th><th>Costo</th><th /></tr></thead>
            <tbody>
              {draft.map((line, index) => {
                const saved = recipe?.lines.find(item => item.ingredientId === line.ingredientId && String(item.qty) === line.qty)
                return (
                  <tr key={index}>
                    <td>
                      <select aria-label={`Insumo ${index + 1}`} disabled={!canEdit} onChange={event => setDraft(current => current.map((item, i) => (i === index ? { ...item, ingredientId: event.target.value } : item)))} value={line.ingredientId}>
                        <option value=''>Selecciona</option>
                        {ingredients.map(product => <option key={product.pId} value={product.pId}>{product.pName}</option>)}
                        {line.ingredientId && !ingredients.some(product => product.pId === line.ingredientId) && (
                          <option value={line.ingredientId}>{recipe?.lines.find(item => item.ingredientId === line.ingredientId)?.ingredientName ?? 'Insumo'}</option>
                        )}
                      </select>
                    </td>
                    <td><input aria-label={`Cantidad ${index + 1}`} disabled={!canEdit} inputMode='numeric' onChange={event => setDraft(current => current.map((item, i) => (i === index ? { ...item, qty: event.target.value.replace(/\D/g, '') } : item)))} value={line.qty} /></td>
                    <td>{money(saved?.unitCost ?? null)}</td>
                    <td>{money(saved?.cost ?? null)}</td>
                    <td>{canEdit && <Button onClick={() => setDraft(current => current.filter((_, i) => i !== index))}>Quitar</Button>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {canEdit && (
            <div className={styles.header}>
              <Button onClick={() => setDraft(current => [...current, { ingredientId: '', qty: '' }])}>Agregar insumo</Button>
              {recipe && <Button disabled={saving} onClick={() => { void removeProductRecipe(plateId).then(result => notify(result, 'Receta quitada')) }}>Quitar receta</Button>}
              <Button disabled={saving || draft.length === 0} onClick={() => { void save() }} primary>Guardar versión</Button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
