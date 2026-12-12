import http from 'node:http'

/**
 * Minimal client for the isolated E2E backend (setup only; tests use the UI).
 */
export const backendUrl = (): string => process.env.E2E_BACKEND_URL ?? 'http://localhost:4200'

export const PASSWORD = 'Clave-segura-1'

// node:http sin tiempo límite de cabeceras (fetch corta a los 300 s; crear un comercio puede tardar más con carga).
const post = (path: string, body: unknown, headers: Record<string, string> = {}): Promise<{ status: number, json: any }> =>
  new Promise((resolve, reject) => {
    const payload = JSON.stringify(body)
    const request = http.request(`${backendUrl()}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload), ...headers }
    }, response => {
      const chunks: Buffer[] = []
      response.on('data', chunk => chunks.push(chunk as Buffer))
      response.on('end', () => {
        let json: any = null
        try { json = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { json = null }
        resolve({ status: response.statusCode ?? 0, json })
      })
    })
    request.on('error', reject)
    request.end(payload)
  })

export const register = async (name: string, email: string): Promise<string> => {
  const { status, json } = await post('/api/auth/register', { name, email, password: PASSWORD })
  if (status !== 201) throw new Error(`register ${email}: ${status} ${JSON.stringify(json)}`)
  return String(json.data.user.id)
}

export const login = async (email: string): Promise<string> => {
  const { status, json } = await post('/api/auth/password', { email, password: PASSWORD })
  if (status !== 200) throw new Error(`login ${email}: ${status} ${JSON.stringify(json)}`)
  return String(json.data.token)
}

export const gql = async <T = any>(query: string, variables: Record<string, unknown>, token: string, store?: string): Promise<T> => {
  const { json } = await post('/graphql', { query, variables }, {
    authorization: `Bearer ${token}`,
    ...(store ? { restaurant: store } : {})
  })
  if (json?.errors?.length) throw new Error(`GraphQL: ${JSON.stringify(json.errors[0]?.message)} (${query.slice(0, 60)})`)
  return json.data as T
}

export const createStore = async (token: string, storeName: string): Promise<string> => {
  const { economicActivities } = await gql<{ economicActivities: Array<{ eaCode: string }> }>('{ economicActivities { eaCode } }', {}, token)
  const legal = {
    personType: 'NATURAL',
    documentType: 'CC',
    documentNumber: String(1_000_000_000 + Math.floor(Math.random() * 8_999_999_999)).slice(0, 10),
    businessName: storeName,
    taxRegime: 'NO_RESPONSABLE_IVA',
    primaryActivity: economicActivities[0].eaCode,
    acceptTerms: true,
    acceptPrivacy: true,
    acceptFundsOrigin: true
  }
  const data = await gql<{ newRegisterStore: { success: boolean, idStore: string, message: string } }>(
    'mutation($input: IStore){ newRegisterStore(input:$input){ success idStore message } }',
    { input: { storeName, emailStore: 'ignored@e2e.test', storePhone: '3001112233', catStore: null, legal } },
    token
  )
  if (!data.newRegisterStore.success) throw new Error(`store ${storeName}: ${data.newRegisterStore.message}`)
  return data.newRegisterStore.idStore
}

export const createRole = async (token: string, store: string, name: string, permissions: Record<string, string[]>): Promise<string> => {
  const data = await gql<{ createRoleMutation: { success: boolean, message: string, data: { idRole: string } | null } }>(
    'mutation($input: IRole!){ createRoleMutation(input:$input){ success message data { idRole } } }',
    { input: { name, priority: 5, permissions } },
    token,
    store
  )
  if (!data.createRoleMutation.data?.idRole) throw new Error(`role ${name}: ${data.createRoleMutation.message}`)
  return data.createRoleMutation.data.idRole
}

/** Invites by e-mail; returns the invitation PATH (the host may be a LAN alias). */
export const invite = async (token: string, store: string, name: string, email: string, idRole: string): Promise<string> => {
  const data = await gql<{ inviteEmployee: { delivery: { inviteUrl: string } } }>(
    'mutation($input: InviteEmployeeInput!){ inviteEmployee(input:$input){ delivery { inviteUrl } } }',
    { input: { name, email, idRole, channel: 'EMAIL' } },
    token,
    store
  )
  return new URL(data.inviteEmployee.delivery.inviteUrl).pathname
}

export const acceptWithSession = async (token: string, invitationPath: string): Promise<void> => {
  const invitationToken = decodeURIComponent(invitationPath.split('/invitation/')[1])
  await gql('mutation($token: String!){ acceptEmployeeInvitation(token:$token){ success } }', { token: invitationToken }, token)
}
