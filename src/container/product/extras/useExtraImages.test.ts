import {
  dataUrlToFile, pairCreatedExtras, previewToFile, savedExtraId, shiftPendingAfterRemoval
} from './useExtraImages'

describe('useExtraImages helpers', () => {
  it('builds the upload file from the cropped preview data URL', async () => {
    const file = dataUrlToFile(`data:image/jpeg;base64,${btoa('cropped-bytes')}`, 'photo.png')

    expect(file.name).toBe('photo.png')
    expect(file.type).toBe('image/jpeg')
    expect(file.size).toBe('cropped-bytes'.length)
    const text = await new Promise<string>(resolve => {
      const reader = new FileReader()
      reader.onload = () => { resolve(String(reader.result)) }
      reader.readAsText(file)
    })
    expect(text).toBe('cropped-bytes')
  })

  it('fetches the cropped image when the preview is a blob URL', async () => {
    const cropped = new Blob(['cropped'], { type: 'image/jpeg' })
    const fetchMock = jest.fn().mockResolvedValue({ blob: async () => cropped })
    const original = global.fetch
    global.fetch = fetchMock as unknown as typeof fetch
    try {
      const file = await previewToFile('blob:http://localhost/abc', 'photo.png')

      expect(fetchMock).toHaveBeenCalledWith('blob:http://localhost/abc')
      expect(file.name).toBe('photo.png')
      expect(file.type).toBe('image/jpeg')
      expect(file.size).toBe('cropped'.length)
    } finally {
      global.fetch = original
    }
  })

  it('decodes a data URL preview (GIF) without fetching', async () => {
    const fetchMock = jest.fn()
    const original = global.fetch
    global.fetch = fetchMock as unknown as typeof fetch
    try {
      const file = await previewToFile(`data:image/gif;base64,${btoa('GIF89a')}`, 'anim.gif')

      expect(fetchMock).not.toHaveBeenCalled()
      expect(file.type).toBe('image/gif')
      expect(file.size).toBe(6)
    } finally {
      global.fetch = original
    }
  })

  it('decodes non-base64 data URLs', () => {
    const file = dataUrlToFile('data:image/svg+xml,%3Csvg%2F%3E', 'icon.svg')

    expect(file.type).toBe('image/svg+xml')
    expect(file.size).toBe('<svg/>'.length)
  })

  it('pairs unsaved rows, in order, with the extras created on save', () => {
    const lines = [{ exPid: 'saved-1' }, { exPid: null }, { exPid: '' }, { exPid: 'saved-2' }, {}]
    const created = [{ exPid: 'new-a' }, { exPid: 'new-b' }, { exPid: 'new-c' }]

    expect([...pairCreatedExtras(lines, created)]).toEqual([[1, 'new-a'], [2, 'new-b'], [4, 'new-c']])
  })

  it('ignores rows the backend did not create', () => {
    expect([...pairCreatedExtras([{ exPid: null }, { exPid: null }], [{ exPid: 'only-one' }])]).toEqual([[0, 'only-one']])
  })

  it('keeps pending images aligned when a row is removed', () => {
    const pending = new Map([[0, 'a'], [2, 'c'], [3, 'd']])

    expect([...shiftPendingAfterRemoval(pending, 2)]).toEqual([[0, 'a'], [2, 'd']])
    expect([...shiftPendingAfterRemoval(pending, 1)]).toEqual([[0, 'a'], [1, 'c'], [2, 'd']])
  })

  it('treats empty ids as unsaved', () => {
    expect(savedExtraId({ exPid: '' })).toBeNull()
    expect(savedExtraId({ exPid: 7 })).toBe('7')
  })
})
