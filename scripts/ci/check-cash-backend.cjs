#!/usr/bin/env node
/** Verify that the backend bundled with the desktop app accepts the cash context query in npm-pkg-hook. */
const fs = require('node:fs')
const path = require('node:path')
const { parse } = require('graphql')

const root = path.resolve(__dirname, '../..')
const backend = path.resolve(process.argv[2] || path.join(root, '../front-back-server'))
const queryFile = path.join(root, 'node_modules/npm-pkg-hook/src/hooks/useCashManagement/queries.ts')
const schemaFile = path.join(backend, 'src/modules/cash_management/interfaces/graphql/cash-management.gql')
const resolverFile = path.join(backend, 'src/modules/cash_management/interfaces/graphql/resolvers/cash.resolver.ts')

function fail(message) {
  console.error(`::error::Backend incompatible con la caja del frontend: ${message}`)
  process.exit(1)
}

for (const file of [queryFile, schemaFile, resolverFile]) {
  if (!fs.existsSync(file)) fail(`falta ${file}`)
}

const querySource = fs.readFileSync(queryFile, 'utf8')
const match = querySource.match(/export const CASH_CONTEXT\s*=\s*gql`([^`]+)`/)
if (!match) fail('no se pudo leer CASH_CONTEXT de npm-pkg-hook')

const query = parse(match[1])
const context = query.definitions
  .filter(definition => definition.kind === 'OperationDefinition')
  .flatMap(definition => definition.selectionSet.selections)
  .find(field => field.kind === 'Field' && field.name.value === 'cashManagementContext')
if (!context?.selectionSet) fail('CASH_CONTEXT no selecciona cashManagementContext')

const required = context.selectionSet.selections
  .filter(field => field.kind === 'Field')
  .map(field => field.name.value)
const schema = parse(fs.readFileSync(schemaFile, 'utf8'))
const fields = new Set(schema.definitions
  .filter(definition => definition.kind === 'ObjectTypeDefinition' && definition.name.value === 'CashManagementContext')
  .flatMap(definition => definition.fields?.map(field => field.name.value) || []))
for (const field of required) {
  if (!fields.has(field)) fail(`falta CashManagementContext.${field} en ${schemaFile}`)
}

const resolver = fs.readFileSync(resolverFile, 'utf8')
if (required.includes('canSpend') && !/\bcanSpend\s*:/.test(resolver)) {
  fail(`falta resolver canSpend en ${resolverFile}`)
}
console.log(`Contrato de caja compatible: ${required.length} campos de CashManagementContext.`)
