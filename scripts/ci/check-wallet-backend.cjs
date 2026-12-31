#!/usr/bin/env node
/** Fail a release when its pinned backend cannot serve the wallet API used by the POS. */
const fs = require('node:fs')
const path = require('node:path')

const backend = path.resolve(process.argv[2] || 'backend-source')
const schemaFile = path.join(backend, 'src/modules/wallet_payments/interfaces/graphql/wallet-payments.gql')
const resolversFile = path.join(backend, 'src/shared/infrastructure/graphql/resolvers.ts')

const required = {
  Query: ['walletPaymentSetup', 'walletCheckout', 'walletPendingCheckouts', 'walletIncidents', 'inspectWalletQr'],
  Mutation: [
    'saveWalletAccount', 'retireWalletAccount', 'testWalletAccount', 'saveWalletManualAccount',
    'setWalletManualActive', 'retireWalletManualAccount', 'saveWalletSettings',
    'confirmWalletManualPayment', 'startWalletCheckout', 'nextWalletQr',
    'refreshWalletCheckout', 'releaseWalletCheckout', 'retryWalletSettlement',
    'requestWalletReversal', 'resolveWalletIncident',
  ],
}

function fail(message) {
  console.error(`::error::Backend incompatible con los cobros QR: ${message}`)
  process.exitCode = 1
}

if (process.env.NEXT_PUBLIC_WALLET_PAYMENTS_ENABLED !== 'true') {
  console.log('Cobros QR desactivados: no se requiere la API del backend.')
} else if (!fs.existsSync(schemaFile)) {
  fail(`falta ${path.relative(backend, schemaFile)}. Revisa BACKEND_REF.`)
} else {
  const { parse } = require('graphql')
  const document = parse(fs.readFileSync(schemaFile, 'utf8'))
  for (const [type, fields] of Object.entries(required)) {
    const names = new Set(document.definitions
      .filter(def => ['ObjectTypeDefinition', 'ObjectTypeExtension'].includes(def.kind) && def.name.value === type)
      .flatMap(def => def.fields?.map(field => field.name.value) || []))
    for (const name of fields) {
      if (!names.has(name)) fail(`falta ${type}.${name} en ${path.relative(backend, schemaFile)}.`)
    }
  }
  for (const [file, marker] of [[resolversFile, 'walletPaymentsResolvers.Query'], [resolversFile, 'walletPaymentsResolvers.Mutation']]) {
    if (!fs.existsSync(file) || !fs.readFileSync(file, 'utf8').includes(marker)) {
      fail(`falta registrar ${marker} en ${path.relative(backend, file)}.`)
    }
  }
  if (!process.exitCode) console.log('Backend compatible con las operaciones GraphQL de cobros QR.')
}
