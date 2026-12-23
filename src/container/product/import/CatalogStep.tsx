'use client'

import {
  type ProductImportJobPayload, type ProductImportNameCount, useCategoriesProduct, useProductImportMutations, useThirdParties, useThirdPartyMutations
} from 'npm-pkg-hook'
import {
 Button, CheckboxCube, getGlobalStyle, InputHooks, SegmentedControl, Text 
} from 'pkg-components'
import { useId, useMemo, useState } from 'react'

import {
 type SupplierFormValues, toFlags, toInput 
} from '../../suppliers/form'
import { SupplierDialog } from '../../suppliers/SupplierDialog'
import {
  CompactSelect, EmptyState, type Option, productsText, StepFooter
} from './shared'
import { catalogReady, type WizardStepProps } from './steps'
import styles from './styles.module.css'

type CategoryMode = 'create' | 'use' | 'rename'
type SupplierMode = 'use' | 'create' | 'none'
interface StoreCategory { carProId: string, pName: string }

const CategoryCard = ({ item, categories, disabled, onApply }: {
  item: ProductImportNameCount, categories: Option[], disabled: boolean, onApply: (mode: CategoryMode, value: string) => void
}) => {
  const id = useId()
  const [mode, setMode] = useState<CategoryMode>('create')
  const [categoryId, setCategoryId] = useState('')
  const [name, setName] = useState(item.name)
  const renamed = name.trim()
  const ready = mode === 'create' || (mode === 'use' ? categoryId !== '' : renamed !== '' && renamed !== item.name)
  return (
    <li className={styles.sectionCard}>
      <div className={styles.inline}>
        <Text weight='bold'>«{item.name}»</Text>
        <Text color='gray-dark' size='sm'>{productsText(item.rows)}</Text>
      </div>
      <SegmentedControl<CategoryMode>
        ariaLabel={`Qué hacer con la categoría ${item.name}`}
        disabled={disabled}
        options={[{ value: 'create', label: 'Crearla' }, { value: 'use', label: 'Usar una existente' }, { value: 'rename', label: 'Corregir el nombre' }]}
        value={mode}
        variant='chips'
        onChange={setMode}
      />
      <div className={styles.fieldRow}>
        {mode === 'use' && <CompactSelect disabled={disabled} label={`Categoría existente para ${item.name}`} options={categories} placeholder='Elige una categoría' value={categoryId} onChange={setCategoryId} />}
        {mode === 'rename' && (
          <InputHooks
            aria-label={`Nombre correcto de la categoría ${item.name}`}
            density='compact'
            disabled={disabled}
            maxLength={60}
            name={`${id}-name`}
            title='Nombre correcto'
            value={name}
            onChange={(event: { target: { value: string } }) => setName(event.target.value)}
          />
        )}
        <div>
          <Button disabled={disabled || !ready} primary type='button' onClick={() => onApply(mode, mode === 'use' ? categoryId : renamed)}>
            Aplicar a {productsText(item.rows)}
          </Button>
        </div>
      </div>
    </li>
  )
}

const SupplierCard = ({ item, suppliers, disabled, canCreate, onSearch, onApply }: {
  item: ProductImportNameCount, suppliers: Option[], disabled: boolean, canCreate: boolean, onSearch: (query: string) => void,
  onApply: (mode: SupplierMode, supplierId: string, link: boolean) => void
}) => {
  const id = useId()
  const [mode, setMode] = useState<SupplierMode>('use')
  const [supplierId, setSupplierId] = useState('')
  const [link, setLink] = useState(true)
  const options: Array<{ value: SupplierMode, label: string }> = [
    { value: 'use', label: 'Usar uno existente' },
    ...(canCreate ? [{ value: 'create' as const, label: 'Crear proveedor' }] : []),
    { value: 'none', label: 'No asociar proveedor' }
  ]
  return (
    <li className={styles.sectionCard}>
      <div className={styles.inline}>
        <Text weight='bold'>«{item.name}»</Text>
        <Text color='gray-dark' size='sm'>{productsText(item.rows)}</Text>
      </div>
      <SegmentedControl<SupplierMode> ariaLabel={`Qué hacer con el proveedor ${item.name}`} disabled={disabled} options={options} value={mode} variant='chips' onChange={setMode} />
      {mode !== 'none' && (
        <CheckboxCube checked={link} disabled={disabled} id={`${id}-link`} size='sm' label='Agregar estos productos al catálogo del proveedor' onChange={() => setLink(current => !current)} />
      )}
      <div className={styles.fieldRow}>
        {mode === 'use' && (
          <CompactSelect disabled={disabled} label={`Proveedor existente para ${item.name}`} options={suppliers} placeholder='Busca por nombre o documento' value={supplierId} onChange={setSupplierId} onSearch={onSearch} />
        )}
        <div>
          <Button disabled={disabled || (mode === 'use' && supplierId === '')} primary type='button' onClick={() => onApply(mode, supplierId, link)}>
            {mode === 'create' ? 'Crear proveedor…' : `Aplicar a ${productsText(item.rows)}`}
          </Button>
        </div>
      </div>
    </li>
  )
}

/** Paso 3: categorías y proveedores del archivo que no existen en el comercio. Cada decisión aplica a todos sus productos. */
export const CatalogStep = ({ jobId, summary, canEdit, onBack, onNext }: WizardStepProps) => {
  const mutations = useProductImportMutations()
  const thirdPartyMutations = useThirdPartyMutations()
  const [storeCategories] = useCategoriesProduct()
  const [supplierSearch, setSupplierSearch] = useState('')
  const supplierList = useThirdParties({ role: 'SUPPLIER', search: supplierSearch, limit: 50 })
  const [creating, setCreating] = useState<{ name: string, link: boolean } | null>(null)
  const [feedback, setFeedback] = useState('')
  const [failure, setFailure] = useState('')

  const categories = summary?.unresolvedCategories ?? []
  const suppliers = summary?.unresolvedSuppliers ?? []
  const categoryOptions: Option[] = ((storeCategories ?? []) as StoreCategory[]).map(category => ({ value: category.carProId, label: category.pName }))
  const supplierOptions: Option[] = supplierList.items.map(supplier => ({ value: supplier.id, label: supplier.name }))
  const disabled = !canEdit || mutations.saving
  const ready = catalogReady(summary)

  const report = (result: ProductImportJobPayload, done: string): boolean => {
    setFeedback(result.success ? done : '')
    setFailure(result.success ? '' : result.message || 'No se pudo aplicar el cambio. Inténtalo de nuevo.')
    return result.success
  }
  const applyCategory = async (item: ProductImportNameCount, mode: CategoryMode, value: string) => {
    if (!jobId) {return}
    const filter = { category: item.name }
    if (mode === 'create') {report(await mutations.bulkUpdateProductImportRows(jobId, { filter, createCategory: true }), `Se creará la categoría «${item.name}» al importar.`)}
    if (mode === 'use') {report(await mutations.bulkUpdateProductImportRows(jobId, { filter, categoryId: value, createCategory: false }), `${productsText(item.rows)} quedarán en la categoría elegida.`)}
    // El patch masivo no escribe texto: el nombre se corrige fila por fila.
    if (mode === 'rename') {report(await mutations.patchProductImportRowsByFilter(jobId, filter, { category: value }), `Se cambió «${item.name}» por «${value}».`)}
  }
  const createAllCategories = async () => {
    if (!jobId) {return}
    report(await mutations.bulkUpdateProductImportRows(jobId, { filter: { unresolvedCategory: true }, createCategory: true }), 'Las categorías nuevas se crearán al importar.')
  }
  const linkSupplier = async (name: string, supplierId: string, link: boolean) =>
    jobId ? report(await mutations.bulkUpdateProductImportRows(jobId, { filter: { supplier: name }, supplierId, linkSupplier: link }), `«${name}» quedó asociado al proveedor.`) : false
  const applySupplier = async (item: ProductImportNameCount, mode: SupplierMode, supplierId: string, link: boolean) => {
    if (!jobId) {return}
    if (mode === 'create') { setCreating({ name: item.name, link }); return }
    if (mode === 'use') { await linkSupplier(item.name, supplierId, link); return }
    report(
      await mutations.patchProductImportRowsByFilter(jobId, { supplier: item.name }, { clearFields: ['supplier', 'supplierId'], linkSupplier: false }),
      `${productsText(item.rows)} se importarán sin proveedor.`
    )
  }
  // Referencia estable: el formulario se reinicia cuando cambia su estado.
  const supplierDraft = useMemo(() => creating ? { mode: 'create' as const, name: creating.name } : null, [creating])
  const createSupplier = async (values: SupplierFormValues): Promise<boolean> => {
    if (!creating) {return false}
    const result = await thirdPartyMutations.createThirdParty(toInput(values), toFlags(values))
    if (!result?.success || !result.thirdParty) {
      setFailure(result?.message ?? 'No se pudo crear el proveedor.')
      return false
    }
    return linkSupplier(creating.name, result.thirdParty.id, creating.link)
  }

  return (
    <div className={styles.panel}>
      <div aria-live='polite' role='status'>{feedback && <Text color='gray-dark' size='sm'>{feedback}</Text>}</div>
      {failure && <div className={styles.alert} role='alert'><Text>{failure}</Text></div>}

      {categories.length === 0 && suppliers.length === 0 && (
        <EmptyState title='No hay nada por resolver'>Las categorías y los proveedores de tu archivo ya existen en tu comercio.</EmptyState>
      )}

      {categories.length > 0 && (
        <section className={styles.panel}>
          <div className={styles.stack}>
            <Text as='h4' weight='bold'>{categories.length === 1 ? '1 categoría por resolver' : `${categories.length} categorías por resolver`}</Text>
            <Text color='gray-dark' size='sm'>Estas categorías vienen en tu archivo y no existen en tu comercio. Lo que elijas se aplica a todos sus productos.</Text>
          </div>
          {categories.length > 1 && canEdit && (
            <div><Button disabled={disabled} primary type='button' onClick={() => { void createAllCategories() }}>Crear todas las categorías</Button></div>
          )}
          <ul className={styles.cardList}>
            {categories.map(item => <CategoryCard categories={categoryOptions} disabled={disabled} item={item} key={item.name} onApply={(mode, value) => { void applyCategory(item, mode, value) }} />)}
          </ul>
        </section>
      )}

      {suppliers.length > 0 && (
        <section className={styles.panel}>
          <div className={styles.stack}>
            <Text as='h4' weight='bold'>{suppliers.length === 1 ? '1 proveedor por resolver' : `${suppliers.length} proveedores por resolver`}</Text>
            <Text color='gray-dark' size='sm'>
              Asociar un proveedor solo indica a quién le compras estos productos. No registra una compra ni una deuda: eso se decide en el siguiente paso.
            </Text>
          </div>
          <ul className={styles.cardList}>
            {suppliers.map(item => (
              <SupplierCard
                canCreate={canEdit}
                disabled={disabled}
                item={item}
                key={item.name}
                suppliers={supplierOptions}
                onApply={(mode, supplierId, link) => { void applySupplier(item, mode, supplierId, link) }}
                onSearch={setSupplierSearch}
              />
            ))}
          </ul>
        </section>
      )}

      <SupplierDialog
        state={supplierDraft}
        submitting={mutations.saving || thirdPartyMutations.saving}
        onClose={() => setCreating(null)}
        onScheduleProfile={async () => false}
        onSubmit={values => createSupplier(values)}
        // El asistente también corre dentro de un modal: sin esta capa el diálogo quedaría detrás.
        zIndex={getGlobalStyle('--z-index-modal')}
      />

      <StepFooter
        hint={ready ? '' : categories.length > 0 ? 'Resuelve las categorías para continuar.' : 'Resuelve los proveedores: hay compras que los necesitan.'}
        nextDisabled={!ready}
        onBack={onBack}
        onNext={onNext}
      />
    </div>
  )
}
