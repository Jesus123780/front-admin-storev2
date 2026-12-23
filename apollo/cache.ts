'use client'

import { InMemoryCache, type Reference } from '@apollo/client'
import { concatPagination } from '@apollo/client/utilities'

import { isLoggedVar } from './helpers/is-logged-var'


type CacheRow = Record<string, unknown>

/** Límite pedido por la consulta; sin argumento, sin límite. */
const maxOf = (args: Record<string, unknown> | null): number => typeof args?.max === 'number' ? args.max : Infinity

const mergeArraysWithDuplicates = (existing: readonly CacheRow[] = [], incoming: readonly CacheRow[] = [], max = Infinity, uniqueKey: string | null = null): CacheRow[] => {
  const merged = Array.isArray(existing) ? existing?.slice(0) : []
  if (Array.isArray(incoming)) {
    for (let i = 0; i < incoming?.length && merged.length < max; ++i) {
      const item = incoming[i]
      if (uniqueKey) {
        const index = merged.findIndex((existingItem) => {return existingItem[uniqueKey] === item[uniqueKey]})
        if (index >= 0) {
          merged[index] = item
        } else {
          merged.push(item)
        }
      } else {
        merged.push(item)
      }
    }
  }
  return merged
}

export const DATE_KEYS_REGEX = /(^createdAt$|^updatedAt$|created_at|updated_at)/i


export const cache = new InMemoryCache({
  typePolicies: {
    /**
     * Orders: pCodeRef is unique per store table (tenant), so the stable identity is
     * idStore + pCodeRef; the store in the key also keeps tenants apart in the cache.
     * Objects without both fields (some legacy queries) stay unnormalized.
     */
    StoreOrders: {
      keyFields: order => {
        const { idStore, pCodeRef, id } = order as { idStore?: unknown; pCodeRef?: unknown; id?: unknown }
        if (typeof idStore === 'string' && idStore !== '' && typeof pCodeRef === 'string' && pCodeRef !== '') {
          return `StoreOrders:${idStore}:${pCodeRef}`
        }
        // Legacy selections without store/code keep Apollo's previous default identity.
        return typeof id === 'string' || typeof id === 'number' ? `StoreOrders:${String(id)}` : false
      }
    },
    /**
     * Catalog units are identified by their own id so realtime availability (on hand /
     * committed / available) updates the one card it concerns. Selections without the
     * id stay unnormalized (no write errors for legacy queries).
     */
    ProductFood: {
      keyFields: product => {
        const { pId } = product as { pId?: unknown }
        return typeof pId === 'string' && pId !== '' ? `ProductFood:${pId}` : false
      }
    },
    ExtProductFood: {
      keyFields: extra => {
        const { exPid } = extra as { exPid?: unknown }
        return typeof exPid === 'string' && exPid !== '' ? `ExtProductFood:${exPid}` : false
      }
    },
    /** Inventory units (Existencias): a product and an extra may share an id, so the kind is part of the key. */
    ManagedUnit: {
      keyFields: unit => {
        const { kind, id } = unit as { kind?: unknown; id?: unknown }
        return typeof kind === 'string' && typeof id === 'string' && id !== '' ? `ManagedUnit:${kind}:${id}` : false
      }
    },
    /** Table floor: one entry per table; its status/session are replaced by each fresh read. */
    FloorTable: {
      keyFields: ['tableId'],
      fields: {
        session: { merge: false },
        // Derived from the session in cache, so optimistic session changes show on the floor at once.
        status: {
          read (existing: string | undefined, { readField }) {
            if (Number(readField('tableState') ?? 1) === 0) {return 'INACTIVE'}
            const session = readField<Reference | null>('session')
            if (session === null || session === undefined) {return existing === undefined ? undefined : 'AVAILABLE'}
            const status = readField<string>('status', session)
            if (status === 'PAYMENT_PENDING') {return 'PAYMENT_PENDING'}

            return status === 'OPEN' ? 'OCCUPIED' : 'AVAILABLE'
          }
        }
      }
    },
    /** Open tabs: realtime events refetch one session and the floor entry follows by reference. */
    TableSession: { keyFields: ['sessionId'], fields: { items: { merge: false } } },
    TableSessionItem: { keyFields: ['itemId'] },
    /**
     * Snapshot of the table on each sale (name/section at sale time): never normalized,
     * two sales of the same table may legitimately show different names.
     */
    SaleTable: { keyFields: false },
    Query: {
      fields: {
        tableFloor: { merge: false },
        isLogged: {
          read: () => {return isLoggedVar()}
        },
        allPosts: concatPagination(),
        getStoreOrdersFinal: {
          keyArgs: ['idStore', 'search', 'statusOrder'],
          merge(existing, incoming, { args }) {
            try {
              // Verificar que el objeto exista y tenga la propiedad getStoreOrders
              const existingResults = existing?.getStoreOrders ?? []
              const incomingResults = incoming?.getStoreOrders ?? []
              // Concatenamos los resultados entrantes con los existentes
              const merged = [...existingResults]
              for (let i = 0; i < incomingResults.length && merged.length < maxOf(args); ++i) {
                const incomingResult = incomingResults[i]
                // Verificar que el objeto exista y tenga la propiedad pCodeRef
                if (incomingResult?.pCodeRef && !merged.some(existingResult => {return existingResult.pCodeRef === incomingResult.pCodeRef})) {
                  merged.push(incomingResult)
                }
              }
              return {
                ...incoming,
                getStoreOrdersFinal: merged
              }
            } catch (error) {
              return existing
            }
          }
        },
        getAllSalesStoreTotal: {
          merge(existing = {}, incoming) {
            return { ...existing, ...incoming }
          }
        },
        // getAllSalesStore: {
        //   keyArgs: ['idStore', 'search', 'max', 'fromDate', 'toDate'],
        //   merge(existing, incoming, { args }) {
        //     try {
        //       // Verificar que el objeto exista y tenga la propiedad getAllSalesStore
        //       const existingResults = existing?.getAllSalesStore ?? []
        //       const incomingResults = incoming?.getAllSalesStore ?? []
        //       // Concatenamos los resultados entrantes con los existentes
        //       const merged = [...existingResults]
        //       for (let i = 0; i < incomingResults.length && merged.length < max; ++i) {
        //         const incomingResult = incomingResults[i]
        //         // Verificar que el objeto exista y tenga la propiedad pCodeRef
        //         if (incomingResult?.pCodeRef && !merged.some(existingResult => {return existingResult.pCodeRef === incomingResult.pCodeRef})) {
        //           merged.push(incomingResult)
        //         }
        //       }
        //       return {
        //         ...incoming,
        //         getAllSalesStore: merged
        //       }
        //     } catch (error) {
        //       return existing
        //     }
        //   }
        // },
        // productFoodsAll: {
        //   keyArgs: ['categories', 'desc', 'fromDate', 'gender', 'pState', 'search', 'toDate'],
        //   merge(existing, incoming, { args }) {
        //     const merged = Array.isArray(existing) ? existing?.slice(0) : []
        //     for (let i = 0; i < incoming?.length && merged.length < max; ++i) {
        //       const item = incoming[i]
        //       const index = merged.findIndex((existingItem) => {return existingItem.pId === item.pId})
        //       if (index >= 0) {
        //         merged[index] = item
        //       } else {
        //         merged.push(item)
        //       }
        //     }
        //     return merged
        //   }
        // },
        getCatProductsWithProduct: {
          keyArgs: ['search', 'productName', 'min', 'max', 'gender', 'desc', 'categories'],
          merge(existing, incoming, { args }) {
            const merged = {
              ...incoming,
              catProductsWithProduct: mergeArraysWithDuplicates(
                existing?.catProductsWithProduct,
                incoming?.catProductsWithProduct,
                maxOf(args),
                'carProId'
              )
            }
            return merged
          }
        },
        getAllContacts: {
          keyArgs: ['search', 'min', 'max', 'idStore', 'pState'],
          merge(existing, incoming, { args }) {
            const merged = {
              ...incoming,
              getAllContacts: mergeArraysWithDuplicates(
                existing?.getAllContacts,
                incoming?.getAllContacts,
                maxOf(args),
                'contactId'
              )
            }
            return merged
          }
        },
        // `getAllClients` pagina por reemplazo: Apollo lo indexa por todos sus argumentos (estado, orden,
        // fechas y página). Una clave parcial mezclaba clientes activos e inactivos.
        getAllClients: { merge: false }
      }
    }
  }
})
