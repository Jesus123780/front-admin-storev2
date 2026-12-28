const exposed = () => (window as unknown as { __APOLLO_CLIENT__?: unknown }).__APOLLO_CLIENT__

jest.mock('npm-pkg-hook', () => ({
  Cookies: { get: () => undefined },
  SERVICES: { ADMIN_STORE: 'ADMIN_STORE', ADMIN_SERVER: 'ADMIN_SERVER', WEB_SOCKET_CHAT: 'WEB_SOCKET_CHAT' }
}))

afterEach(() => {
  jest.restoreAllMocks()
  delete (window as unknown as { __APOLLO_CLIENT__?: unknown }).__APOLLO_CLIENT__
})

// El cliente expuesto conserva las variables de las mutaciones, incluida la clave del propietario.
it.each([['production', false], ['development', true]])('en %s, cliente expuesto en window: %s', async (environment, visible) => {
  jest.replaceProperty(process, 'env', { ...process.env, NODE_ENV: environment as 'production' | 'development' })
  jest.spyOn(console, 'info').mockImplementation(() => undefined)
  jest.spyOn(console, 'debug').mockImplementation(() => undefined)
  await jest.isolateModulesAsync(async () => {
    const { initializeApollo } = await import('./apolloClient')
    initializeApollo()
    await new Promise(resolve => { setTimeout(resolve, 0) })
  })
  expect(exposed() !== undefined).toBe(visible)
})
