import { quitPrompt, requestQuit } from './quitRequest'

describe('requestQuit', () => {
  it('cierra solo cuando se confirma', async () => {
    const quit = jest.fn()
    await expect(requestQuit({ appName: 'POS', ask: async () => 0, quit })).resolves.toBe(true)
    expect(quit).toHaveBeenCalledTimes(1)
  })

  it('no cierra al cancelar ni al cerrar el diálogo', async () => {
    const quit = jest.fn()
    await expect(requestQuit({ appName: 'POS', ask: async () => 1, quit })).resolves.toBe(false)
    expect(quit).not.toHaveBeenCalled()
  })

  it('ignora una segunda petición mientras el diálogo está abierto', async () => {
    const quit = jest.fn()
    let answer: (value: number) => void = () => undefined
    const ask = jest.fn(async () => await new Promise<number>((resolve) => { answer = resolve }))
    const first = requestQuit({ appName: 'POS', ask, quit })
    await expect(requestQuit({ appName: 'POS', ask, quit })).resolves.toBe(false)
    answer(0)
    await expect(first).resolves.toBe(true)
    expect(ask).toHaveBeenCalledTimes(1)
    expect(quit).toHaveBeenCalledTimes(1)
  })

  it('vuelve a preguntar tras un fallo del diálogo', async () => {
    const quit = jest.fn()
    await expect(requestQuit({ appName: 'POS', ask: async () => { throw new Error('x') }, quit })).rejects.toThrow('x')
    await expect(requestQuit({ appName: 'POS', ask: async () => 0, quit })).resolves.toBe(true)
  })

  it('deja «Cancelar» como opción por defecto', () => {
    const prompt = quitPrompt('POS')
    expect(prompt.buttons[prompt.defaultId]).toBe('Cancelar')
    expect(prompt.cancelId).toBe(prompt.defaultId)
  })
})
