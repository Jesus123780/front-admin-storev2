import {
  ApolloLink, HttpLink, type HttpOptions, type Operation
} from '@apollo/client'
import { filterOperationVariables } from '@apollo/client/link/utils'

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== 'object' || value === null) {return false}
  const prototype = Object.getPrototypeOf(value)
  return prototype === null || prototype === Object.prototype
}

/** Copies the variables with each file replaced by null, and lists the paths where each file was. */
export const extractFiles = (variables: Record<string, unknown>): {
  variables: Record<string, unknown>
  files: Map<Blob, string[]>
} => {
  const files = new Map<Blob, string[]>()
  const visit = (value: unknown, path: string): unknown => {
    // A File is also a Blob.
    if (value instanceof Blob) {
      files.set(value, [...(files.get(value) ?? []), path])
      return null
    }
    if (Array.isArray(value) || (typeof FileList !== 'undefined' && value instanceof FileList)) {
      return Array.from(value as ArrayLike<unknown>, (item, index) => visit(item, `${path}.${index}`))
    }
    if (isPlainObject(value)) {
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, visit(item, `${path}.${key}`)]))
    }
    return value
  }
  return { variables: visit(variables, 'variables') as Record<string, unknown>, files }
}

/**
 * Sends the JSON body that HttpLink prepared as a multipart request with the files
 * (https://github.com/jaydenseric/graphql-multipart-request-spec).
 */
const multipartFetch = (files: Map<Blob, string[]>, send: typeof fetch): typeof fetch => async (uri, init) => {
  const form = new FormData()
  const entries = [...files]
  // The order matters: the server needs the operation and the map before the files.
  form.append('operations', String(init?.body))
  form.append('map', JSON.stringify(Object.fromEntries(entries.map(([, paths], index) => [index + 1, paths]))))
  entries.forEach(([file], index) => {
    if (file instanceof File) {form.append(String(index + 1), file, file.name)}
    else {form.append(String(index + 1), file)}
  })
  // The browser sets the multipart content type with its boundary.
  const headers = Object.fromEntries(
    Object.entries((init?.headers ?? {}) as Record<string, string>).filter(([name]) => name.toLowerCase() !== 'content-type')
  )
  return await send(uri, { ...init, body: form, headers })
}

/** Apollo's HttpLink, plus files (File or Blob) anywhere in the variables. */
export const createUploadLink = (options: HttpOptions = {}): ApolloLink => {
  const jsonLink = new HttpLink(options)

  return new ApolloLink(operation => {
    const { variables, files } = extractFiles(filterOperationVariables(operation.variables, operation.query))
    if (files.size === 0) {return jsonLink.request(operation)}
    // Same operation and context, with the files taken out. The original keeps them for a retry.
    const withoutFiles = Object.create(operation, { variables: { value: variables, enumerable: true } }) as Operation
    const send: typeof fetch = async (uri, init) => await (options.fetch ?? fetch)(uri, init)
    return new HttpLink({ ...options, fetch: multipartFetch(files, send) }).request(withoutFiles)
  })
}
