import {
 gql, useApolloClient, useMutation 
} from '@apollo/client'
import {
 useCallback, useRef, useState 
} from 'react'

import {
 type Category, type CategoryValues, isForbidden 
} from './model'

const EDIT_CATEGORY_PRODUCT = gql`
  mutation EditOneCategoryProduct(
    $pName: String!
    $ProDescription: String
    $carProId: ID!
    $expected: ExpectedCategoryInput
  ) {
    editOneCategoryProduct(
      pName: $pName
      ProDescription: $ProDescription
      carProId: $carProId
      expected: $expected
    ) {
      success
      message
    }
  }
`

const CREATE_CATEGORY_PRODUCT = gql`
  mutation CreateCategoryProductWithId($input: InputCatProducts) {
    updatedProducts(input: $input) {
      success
      message
      data {
        carProId
      }
    }
  }
`

const ARCHIVE_CATEGORY_PRODUCT = gql`
  mutation ArchiveCategoryProduct($carProId: ID!) {
    archiveCategoryProduct(carProId: $carProId) {
      success
      message
    }
  }
`

const RESTORE_CATEGORY_PRODUCT = gql`
  mutation RestoreCategoryProduct($carProId: ID!) {
    restoreCategoryProduct(carProId: $carProId) {
      success
      message
    }
  }
`

/** Todas las listas de categorías de la app: esta tabla, las pestañas de la caja y los selectores. */
const CATEGORY_QUERIES = ['CatProductsPaginated', 'catProductsAll', 'getCatProductsWithProduct']

interface Answer { success: boolean, message: string }

/** `id`: categoría guardada. `error`: motivo que se muestra a la persona; null si se guardó. */
export interface SaveResult { id: string | null, error: string | null }

const CONNECTION_ERROR = 'No se pudo confirmar el cambio. Revisa tu conexión y vuelve a intentarlo.'
const PERMISSION_ERROR = 'No tienes permiso para hacer este cambio.'
const SERVER_ERROR = 'No pudimos guardar el cambio. Vuelve a intentarlo en un momento.'

type GraphQLErrors = Parameters<typeof isForbidden>[0]

/** Motivo para la persona: el del servidor si lo dio; los mensajes técnicos no se muestran. */
const reasonOf = (answer: Answer | null | undefined, errors: GraphQLErrors): string => {
  if (answer?.message) {return answer.message}
  if (!errors?.length) {return CONNECTION_ERROR}
  return isForbidden(errors) ? PERMISSION_ERROR : SERVER_ERROR
}

/** Una excepción es de red salvo que traiga la respuesta del servidor. */
const reasonOfFailure = (error: unknown): string => reasonOf(null, (error as { graphQLErrors?: GraphQLErrors } | null)?.graphQLErrors)

export const useCategoryMutations = () => {
  const client = useApolloClient()
  const [create] = useMutation<{ updatedProducts: (Answer & { data: { carProId: string } | null }) | null }>(CREATE_CATEGORY_PRODUCT)
  const [edit] = useMutation<{ editOneCategoryProduct: Answer | null }>(EDIT_CATEGORY_PRODUCT)
  const [archive] = useMutation<{ archiveCategoryProduct: Answer | null }>(ARCHIVE_CATEGORY_PRODUCT)
  const [restore] = useMutation<{ restoreCategoryProduct: Answer | null }>(RESTORE_CATEGORY_PRODUCT)
  const [saving, setSaving] = useState(false)
  // El estado llega un render tarde: dos toques seguidos se cortan aquí.
  const lock = useRef(false)

  /** Una operación a la vez; null si ya había otra en curso. */
  const exclusive = useCallback(async <T, >(task: () => Promise<T>): Promise<T | null> => {
    if (lock.current) {return null}
    lock.current = true
    setSaving(true)
    try {
      return await task()
    } finally {
      lock.current = false
      setSaving(false)
    }
  }, [])

  const refreshLists = useCallback(async (): Promise<boolean> => {
    try {
      await client.refetchQueries({ include: CATEGORY_QUERIES })
      return true
    } catch {
      return false
    }
  }, [client])

  const save = async (values: CategoryValues, category: Category | null): Promise<SaveResult> => {
    const fields = { pName: values.name, ProDescription: values.description }
    try {
      if (category) {
        const { data, errors } = await edit({
          variables: { ...fields, carProId: category.carProId, expected: { pName: category.pName ?? '', ProDescription: category.ProDescription ?? '' } }
        })
        const answer = data?.editOneCategoryProduct
        return answer?.success ? { id: category.carProId, error: null } : { id: null, error: reasonOf(answer, errors) }
      }
      const { data, errors } = await create({ variables: { input: fields } })
      const answer = data?.updatedProducts
      return answer?.success && answer.data ? { id: answer.data.carProId, error: null } : { id: null, error: reasonOf(answer, errors) }
    } catch (error) {
      return { id: null, error: reasonOfFailure(error) }
    }
  }

  /** Motivo del fallo, o null si cambió de estado. */
  const changeState = async (category: Category, action: 'archive' | 'restore'): Promise<string | null> => {
    const variables = { carProId: category.carProId }
    try {
      if (action === 'archive') {
        const { data, errors } = await archive({ variables })
        return data?.archiveCategoryProduct?.success ? null : reasonOf(data?.archiveCategoryProduct, errors)
      }
      const { data, errors } = await restore({ variables })
      return data?.restoreCategoryProduct?.success ? null : reasonOf(data?.restoreCategoryProduct, errors)
    } catch (error) {
      return reasonOfFailure(error)
    }
  }

  return { changeState, exclusive, refreshLists, save, saving }
}
