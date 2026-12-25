import {
  ApolloLink, execute, gql, Observable
} from '@apollo/client'

import { createUploadLink, extractFiles } from './uploadLink'

const mutation = gql`mutation Save($input: SaveInput, $image: Upload) { save(input: $input, image: $image) }`
const fetchMock = jest.fn()
const run = async (link: ApolloLink, variables: Record<string, unknown>, context = {}) =>
  await new Promise((resolve, reject) => {
    execute(link, { query: mutation, variables, context }).subscribe({ next: resolve, error: reject })
  })
const sent = (call = 0): RequestInit => fetchMock.mock.calls[call][1] as RequestInit
const png = new File(['png'], 'foto ñ.png', { type: 'image/png' })

beforeEach(() => {
  fetchMock.mockReset().mockImplementation(async () => ({
    status: 200, headers: new Map([['content-type', 'application/json']]), text: async () => '{"data":{"save":true}}'
  }))
})

const link = () => createUploadLink({ uri: '/graphql', credentials: 'include', headers: { restaurant: 'r1' }, fetch: fetchMock })

describe('createUploadLink', () => {
  it('sin archivos envía JSON como HttpLink', async () => {
    await expect(run(link(), { input: { name: 'Pan' } })).resolves.toEqual({ data: { save: true } })
    expect(JSON.parse(String(sent().body))).toMatchObject({ operationName: 'Save', variables: { input: { name: 'Pan' } } })
    expect(sent()).toMatchObject({ credentials: 'include', headers: { 'content-type': 'application/json', restaurant: 'r1' } })
  })

  it('con archivos envía multipart en el orden que exige el servidor y sin fijar el tipo de contenido', async () => {
    await run(link(), { image: png, input: { gallery: [png, new Blob(['x'])], name: 'Pan' } }, { headers: { authorization: 'Bearer a' } })
    const form = sent().body as FormData
    expect([...form.keys()]).toEqual(['operations', 'map', '1', '2'])
    expect(JSON.parse(String(form.get('operations'))).variables).toEqual({ image: null, input: { gallery: [null, null], name: 'Pan' } })
    expect(JSON.parse(String(form.get('map')))).toEqual({ 1: ['variables.image', 'variables.input.gallery.0'], 2: ['variables.input.gallery.1'] })
    expect((form.get('1') as File).name).toBe('foto ñ.png')
    const headers = sent().headers as Record<string, string>
    expect(Object.keys(headers).map(name => name.toLowerCase())).not.toContain('content-type')
    expect(headers).toMatchObject({ authorization: 'Bearer a', restaurant: 'r1' })
    expect(sent().credentials).toBe('include')
  })

  it('un reintento de la misma operación (token renovado) vuelve a enviar el archivo', async () => {
    const retry = new ApolloLink((operation, forward) => new Observable(observer => {
      forward(operation).subscribe({
        error: error => { observer.error(error) },
        next: () => {
          operation.setContext({ headers: { authorization: 'Bearer nuevo' } })
          forward(operation).subscribe(observer)
        }
      })
    }))
    await run(ApolloLink.from([retry, link()]), { image: png })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(((sent(1).body as FormData).get('1') as File).name).toBe('foto ñ.png')
    expect(sent(1).headers).toMatchObject({ authorization: 'Bearer nuevo' })
  })

  it('una respuesta 401 llega como error de red con su contenido, igual que en HttpLink', async () => {
    fetchMock.mockImplementation(async () => ({ status: 401, headers: new Map([['content-type', 'application/json']]), text: async () => '{"errors":[{"message":"No"}]}' }))
    await expect(run(link(), { image: png })).rejects.toMatchObject({ statusCode: 401, result: { errors: [{ message: 'No' }] } })
  })

  it('omite variables que la operación no declara', async () => {
    await run(link(), { image: png, other: new File(['a'], 'a.txt') })
    expect([...(sent().body as FormData).keys()]).toEqual(['operations', 'map', '1'])
  })
})

it('extractFiles no modifica el original y respeta fechas y nulos', () => {
  const date = new Date(0)
  const original = { a: [{ file: png }], date, empty: null, none: undefined }
  const { variables, files } = extractFiles(original)
  expect(variables).toEqual({ a: [{ file: null }], date, empty: null, none: undefined })
  expect(original.a[0].file).toBe(png)
  expect(files.get(png)).toEqual(['variables.a.0.file'])
})
