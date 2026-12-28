import {
 type ApolloClient, type DocumentNode, gql 
} from '@apollo/client'

/**
 * Estado actual en el catálogo de algo que se vendió:
 *  - `disabled`: se puede restaurar (producto desactivado; complemento u opción eliminados);
 *  - `archived`: sigue registrado, pero no se vende ni aparece en los listados;
 *  - `removed`: ya no existe;
 *  - `unknown`: no se pudo consultar. Nunca se trata como eliminado.
 */
export type CatalogStatus = 'active' | 'disabled' | 'archived' | 'removed' | 'unknown'
/** Estado del elemento y, si es complemento u opción, el del producto al que pertenece. */
export interface OwnedStatus { owner: CatalogStatus, item: CatalogStatus }

type Client = Pick<ApolloClient<object>, 'query'>
type Id = string | null | undefined

const PRODUCT = gql`query CatalogReferenceProduct($pId: ID) { productFoodsOne(pId: $pId) { pId } }`
const DISABLED_PRODUCT = gql`
  query CatalogReferenceDisabledProduct($pId: String) {
    disabled: productFoodsAll(search: $pId, page: 1, max: 5, pState: 0) { success data { pId } }
    archived: productFoodsAll(search: $pId, page: 1, max: 5, pState: -1) { success data { pId } }
  }
`
const EXTRAS = gql`
  query CatalogReferenceExtras($pId: ID) {
    active: ExtProductFoodsAll(pId: $pId) { exPid }
    deleted: ExtProductFoodsDeleted(pId: $pId) { exPid }
  }
`
const OPTIONALS = gql`
  query CatalogReferenceOptionals($pId: ID) {
    ExtProductFoodsOptionalAll(pId: $pId) { opExPid ExtProductFoodsSubOptionalAll { opSubExPid } }
  }
`

/** Datos de la consulta, o null si falló. El cliente usa `errorPolicy: 'all'`: un fallo también puede llegar resuelto. */
async function read<T> (client: Client, query: DocumentNode, pId: string): Promise<T | null> {
  try {
    const { data, error, errors } = await client.query<T>({ query, variables: { pId }, fetchPolicy: 'network-only' })

    return error || errors?.length ? null : data ?? null
  } catch {
    return null
  }
}

/** `known`: estado que traía la venta; solo se usa si no se puede confirmar el de ahora. */
export async function productStatus (client: Client, pId: string, known?: number | null): Promise<CatalogStatus> {
  const active = await read<{ productFoodsOne: { pId: Id } | null }>(client, PRODUCT, pId)
  if (active === null) {return 'unknown'}
  if (active.productFoodsOne?.pId) {return 'active'}
  // Un fallo interno del servidor llega como un objeto vacío; «no existe», como null.
  if (active.productFoodsOne !== null) {return 'unknown'}
  type Listed = { success?: boolean | null, data: Array<{ pId: Id } | null> | null } | null
  const lists = await read<{ disabled: Listed, archived: Listed }>(client, DISABLED_PRODUCT, pId)
  // Un fallo interno del servidor llega como `success: false` con la lista vacía.
  const answered = lists?.disabled?.success === true && lists.archived?.success === true
  const has = (list?: Listed) => list?.data?.some(row => row?.pId === pId) ?? false
  if (has(lists?.disabled)) {return 'disabled'}
  if (has(lists?.archived) || known === -1) {return 'archived'}
  if (!answered) {return known === 0 ? 'disabled' : 'unknown'}

  // La venta lo daba por desactivado y no aparece: no alcanza para decir que ya no existe.
  return known === 0 ? 'unknown' : 'removed'
}

export async function extraStatus (client: Client, pId: string, extraId: string | null): Promise<OwnedStatus> {
  const owner = await productStatus(client, pId)
  // Ventas antiguas: sin el id original no se puede saber cuál es; se abre su producto.
  if (owner !== 'active' || extraId === null) {return { owner, item: owner }}
  const lists = await read<{ active: Array<{ exPid: Id } | null> | null, deleted: Array<{ exPid: Id } | null> | null }>(client, EXTRAS, pId)
  const has = (list?: Array<{ exPid: Id } | null> | null) => list?.some(item => item?.exPid === extraId) ?? false
  if (!lists?.active) {return { owner, item: 'unknown' }}
  if (has(lists.active)) {return { owner, item: 'active' }}

  if (!lists.deleted) {return { owner, item: 'unknown' }}

  return { owner, item: has(lists.deleted) ? 'disabled' : 'removed' }
}

export async function optionStatus (client: Client, pId: string, optionId: string | null): Promise<OwnedStatus> {
  const owner = await productStatus(client, pId)
  if (owner !== 'active' || optionId === null) {return { owner, item: owner }}
  const lists = await read<{ ExtProductFoodsOptionalAll: Array<{ ExtProductFoodsSubOptionalAll?: Array<{ opSubExPid: Id } | null> | null } | null> | null }>(client, OPTIONALS, pId)
  const groups = lists?.ExtProductFoodsOptionalAll
  if (!groups) {return { owner, item: 'unknown' }}

  // Solo llegan las opciones activas; las demás se buscan en «Opciones eliminadas».
  return { owner, item: groups.some(group => group?.ExtProductFoodsSubOptionalAll?.some(option => option?.opSubExPid === optionId)) ? 'active' : 'disabled' }
}
