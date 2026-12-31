#!/usr/bin/env node
/** Verify refund selections in the installed hook against the backend packaged with the app. */
const fs = require('node:fs')
const path = require('node:path')
const { parse } = require('graphql')

const root = path.resolve(__dirname, '../..')
const backend = path.resolve(process.argv[2] || path.join(root, '../front-back-server'))
const hookFile = path.join(root, 'node_modules/npm-pkg-hook/src/hooks/useSaleRefunds/index.ts')
const schemaFile = path.join(backend, 'src/modules/sales_refunds/interfaces/graphql/sale-refunds.gql')

function fail(message) {
  console.error(`::error::Backend incompatible con las devoluciones del frontend: ${message}`)
  process.exit(1)
}

for (const file of [hookFile, schemaFile]) {
  if (!fs.existsSync(file)) fail(`falta ${file}`)
}

const hook = fs.readFileSync(hookFile, 'utf8')
const schema = parse(fs.readFileSync(schemaFile, 'utf8'))
const fieldsByType = new Map(schema.definitions
  .filter(definition => definition.kind === 'ObjectTypeDefinition')
  .map(definition => [definition.name.value, new Set((definition.fields || []).map(field => field.name.value))]))

const checks = [
  { constant: 'REFUND_FIELDS', type: 'SaleRefundView', root: null },
  { constant: 'GET_REFUND_PREVIEW', type: 'SaleRefundPreview', root: 'getSaleRefundPreview' },
  { constant: 'QUOTE_SALE_REFUND_CASH', type: 'SaleRefundCashQuote', root: 'quoteSaleRefundCash' }
]

for (const { constant, type, root: rootField } of checks) {
  const match = hook.match(new RegExp(`export const ${constant}\\s*=\\s*gql\x60([^\x60]+)\x60`))
  if (!match) fail(`no se pudo leer ${constant} de npm-pkg-hook`)
  const document = parse(match[1])
  const definition = document.definitions[0]
  const selection = rootField == null
    ? definition.selectionSet
    : definition.selectionSet.selections.find(field => field.kind === 'Field' && field.name.value === rootField)?.selectionSet
  if (!selection) fail(`${constant} no selecciona ${rootField ?? type}`)
  const available = fieldsByType.get(type)
  if (!available) fail(`falta el tipo ${type} en ${schemaFile}`)
  for (const field of selection.selections) {
    if (field.kind === 'Field' && !available.has(field.name.value)) fail(`falta ${type}.${field.name.value} en ${schemaFile}`)
  }
}

console.log('Contrato de devoluciones compatible con el backend empaquetado.')
