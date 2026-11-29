import { ApolloLink, Observable } from '@apollo/client'
import { getMainDefinition } from '@apollo/client/utilities'
import type { FieldNode, SelectionNode } from 'graphql'

import { decideOperation } from './accessStore'

const isClientOnly = (field: FieldNode): boolean =>
  Boolean(field.directives?.some(directive => directive.name.value === 'client'))

const rootFields = (selections: readonly SelectionNode[]): FieldNode[] =>
  selections.filter((selection): selection is FieldNode => selection.kind === 'Field')
    .filter(field => field.name.value !== '__typename' && !isClientOnly(field))

/**
 * Skips requests the active role cannot perform (same policy table as the
 * backend). Applies only when EVERY backend root field of the operation is
 * denied; mixed operations go through and the backend answers per field.
 *
 *  - Query    → resolves `null` for those fields without a request (like `skip`).
 *  - Mutation → FORBIDDEN error without a request (the UI should hide the action).
 *
 * Unknown operations (other services, @client) are never blocked, and nothing
 * is blocked until the access snapshot is ready.
 */
export const accessLink = new ApolloLink((operation, forward) => {
  const definition = getMainDefinition(operation.query)

  if (definition.kind !== 'OperationDefinition' || definition.operation === 'subscription') {
    return forward(operation)
  }

  const type = definition.operation === 'mutation' ? 'MUTATION' : 'QUERY'
  const fields = rootFields(definition.selectionSet.selections)

  if (fields.length === 0) {return forward(operation)}

  const allDenied = fields.every(field => decideOperation(type, field.name.value) === 'deny')

  if (!allDenied) {return forward(operation)}

  if (type === 'QUERY') {
    const data = Object.fromEntries(fields.map(field => [field.alias?.value ?? field.name.value, null]))
    return Observable.of({ data })
  }

  return Observable.of({
    errors: [{
      message: 'No tienes permiso para realizar esta acción.',
      extensions: { code: 'FORBIDDEN', clientSide: true }
    }]
  } as never)
})
