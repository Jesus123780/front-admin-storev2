import { gql, useQuery } from '@apollo/client'

/**
 * Store categories that do not serve at tables. The category id is generated on each installation, so its name is the
 * only stable key (same criterion as storeCategoryBanner). Only clear cases: anything else keeps the tables.
 */
const WITHOUT_TABLES = new RegExp(`\\b(${[
  'abarrotes', 'tienda general', 'supermercado', 'minimarket', 'licorera', 'carniceria', 'drogueria', 'farmacia', 'ferreteria',
  'papeleria', 'floristeria', 'muebleria', 'joyeria', 'juguetes', 'jugueteria', 'zapatos', 'zapateria', 'ropa', 'vintage',
  'departamentos', 'electronica', 'tienda tecnologica', 'centro de tecnologia', 'servicio tecnico', 'mascotas', 'veterinario',
  'barberia', 'peluqueria', 'estetica', 'spa', 'tatuajes', 'gimnasio', 'taller', 'estacion de lavado', 'lavanderia', 'agencia de viajes'
].join('|')})\\b`)

const normalize = (value: string): string => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export const isWithoutTables = (categoryName?: string | null): boolean => WITHOUT_TABLES.test(normalize(categoryName ?? ''))

const STORE_HAS_TABLES = gql`
  query storeHasTables {
    storeTables { tableId }
  }
`

/**
 * Whether tables are offered: always, except in a category that does not use them and with no table created. Creating
 * one (Configuración inicial › Mesas) brings them back. When it cannot be read, they are offered.
 */
export const useOffersTables = (categoryName?: string | null): boolean => {
  const withoutTables = isWithoutTables(categoryName)
  const { data, error } = useQuery<{ storeTables: Array<{ tableId: string } | null> | null }>(STORE_HAS_TABLES, {
    skip: !withoutTables, fetchPolicy: 'cache-and-network'
  })
  return !withoutTables || Boolean(error) || Boolean(data?.storeTables?.length)
}
