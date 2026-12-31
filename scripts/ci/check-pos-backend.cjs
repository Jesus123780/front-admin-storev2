#!/usr/bin/env node
/** Check the GraphQL fields used by corrections, categories and inactive inventory. */
const fs = require('node:fs')
const path = require('node:path')
const { parse } = require('graphql')

const root = path.resolve(__dirname, '../..')
const backend = path.resolve(process.argv[2] || path.join(root, '../front-back-server'))
const modules = path.join(backend, 'src/modules')
const requirements = [
  ['sales_corrections/interfaces/graphql/sale-corrections.gql', 'SaleCorrectionSoldLine', ['reference', 'barcode', 'catalogState', 'image']],
  ['sales_corrections/interfaces/graphql/sale-corrections.gql', 'SaleCorrectionSoldExtra', ['catalogState', 'image']],
  ['sales_corrections/interfaces/graphql/sale-corrections.gql', 'SaleCorrectionMethod', ['icon']],
  ['sales_corrections/interfaces/graphql/sale-corrections.gql', 'SaleCorrectionNotice', ['productId', 'extraId']],
  ['category_products/interfaces/graphql/types/category_products.gql', 'catProducts', ['productCount']],
  ['category_products/interfaces/graphql/types/category_products.gql', 'CategoryProductsPaginatedResult', ['stateCounts']],
  ['category_products/interfaces/graphql/types/category_products.gql', 'CategorySortInput', ['field', 'direction']],
  ['category_products/interfaces/graphql/types/category_products.gql', 'Query', ['catProductsPaginated(sort)']],
  ['stock/interfaces/graphql/inventory-availability.gql', 'Query', ['inactiveInventory']]
]

const parsed = new Map()
const missing = []
for (const [relative, type, fields] of requirements) {
  const file = path.join(modules, relative)
  if (!fs.existsSync(file)) { missing.push(`falta ${file}`); continue }
  if (!parsed.has(file)) parsed.set(file, parse(fs.readFileSync(file, 'utf8')))
  const definitions = parsed.get(file).definitions.filter(definition =>
    definition.name?.value === type && ['ObjectTypeDefinition', 'ObjectTypeExtension', 'InputObjectTypeDefinition', 'InputObjectTypeExtension'].includes(definition.kind))
  for (const field of fields) {
    const argument = /^(.+)\((.+)\)$/.exec(field)
    const present = definitions.some(definition => (definition.fields || []).some(candidate =>
      candidate.name.value === (argument?.[1] ?? field) && (!argument || (candidate.arguments || []).some(arg => arg.name.value === argument[2]))))
    if (!present) missing.push(`${type}.${field}`)
  }
}

if (missing.length) {
  for (const field of missing) console.error(`::error::Backend incompatible con el POS: falta ${field}`)
  process.exit(1)
}
console.log('Contratos de correcciones, categorías e inventario compatibles con el backend.')
