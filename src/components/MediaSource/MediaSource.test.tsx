import { useApolloClient, useQuery } from '@apollo/client'
import {
  act, fireEvent, render, screen, waitFor
} from '@testing-library/react'
import React from 'react'

import { downloadMediaAsset, MediaDownloadError } from './downloadAsset'
import { MediaSourceDialog } from './MediaSourceDialog'
import type { MediaPage } from './queries'

jest.mock('@apollo/client', () => ({ ...jest.requireActual('@apollo/client'), useQuery: jest.fn(), useApolloClient: jest.fn() }))
jest.mock('../../../apollo/helpers/session-token', () => ({
  getAccessToken: () => 'access', refreshSession: jest.fn(async () => 'next'), shouldProactivelyRefresh: () => false
}))
jest.mock('npm-pkg-hook', () => ({ Cookies: { get: () => '"store-1"' } }))
jest.mock('../../utils/network/backendUrl', () => ({ backendBaseUrl: () => 'http://pos.local' }))

const asset = { id: '1', kind: 'PHOTO' as const, previewUrl: 'https://x.cdninstagram.com/1.jpg' }
const page = (over: Partial<MediaPage> = {}): { data: { mediaSourceItems: MediaPage } } => ({
  data: {
    mediaSourceItems: {
      success: true, message: '', reason: null, nextCursor: null, account: { username: 'tienda', name: null, pictureUrl: null },
      items: [{ id: '1', kind: 'PHOTO', caption: 'Café', takenAt: null, previewUrl: asset.previewUrl, assets: [asset] }], ...over
    }
  }
})
const query = jest.fn()
const mutate = jest.fn()
const refetch = jest.fn(async () => ({}))
const fetchMock = jest.fn()
const connected = (state = 'CONNECTED', canManage = true): void => {
  (useQuery as jest.Mock).mockReturnValue({ data: { mediaSourceConnection: { provider: 'INSTAGRAM', state, username: 'tienda', canManage } }, loading: false, refetch })
}
const image = (type = 'image/jpeg', status = 200): unknown => ({
  ok: status === 200, status, blob: async () => new Blob(['bytes'], { type }), json: async () => ({ code: 'BUSY', error: 'Hay varias fotos descargándose.' })
})

beforeEach(() => {
  jest.clearAllMocks()
  global.fetch = fetchMock as unknown as typeof fetch
  ;(useApolloClient as jest.Mock).mockReturnValue({ query, mutate })
  query.mockResolvedValue(page())
  connected()
})

describe('MediaSourceDialog', () => {
  it('hands over the chosen photo as a File', async () => {
    fetchMock.mockResolvedValue(image())
    const onPick = jest.fn()
    render(<MediaSourceDialog onHide={jest.fn()} onPick={onPick} provider='INSTAGRAM' show />)
    fireEvent.click(await screen.findByRole('button', { name: 'Foto: Café' }))
    fireEvent.click(screen.getByRole('button', { name: 'Usar foto' }))
    await waitFor(() => { expect(onPick).toHaveBeenCalledTimes(1) })
    expect(onPick.mock.calls[0][0]).toBeInstanceOf(File)
    expect(onPick.mock.calls[0][1]).toBe('1')
  })

  it('discards a photo that arrives after closing', async () => {
    let resolve: (value: unknown) => void = () => undefined
    fetchMock.mockReturnValue(new Promise(done => { resolve = done }))
    const onPick = jest.fn()
    const props = { onHide: jest.fn(), onPick, provider: 'INSTAGRAM' as const }
    const { rerender } = render(<MediaSourceDialog {...props} show />)
    fireEvent.click(await screen.findByRole('button', { name: 'Foto: Café' }))
    fireEvent.click(screen.getByRole('button', { name: 'Usar foto' }))
    await waitFor(() => { expect(fetchMock).toHaveBeenCalled() })
    rerender(<MediaSourceDialog {...props} show={false} />)
    await act(async () => { resolve(image()) })
    expect(onPick).not.toHaveBeenCalled()
  })

  it('never submits the form that opened it', async () => {
    const onSubmit = jest.fn(event => { event.preventDefault() })
    render(<form onSubmit={onSubmit}><MediaSourceDialog onHide={jest.fn()} onPick={jest.fn()} provider='INSTAGRAM' show /></form>)
    await screen.findByRole('button', { name: 'Foto: Café' })
    fireEvent.submit(screen.getByRole('search'))
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('without permission it explains who can connect and offers no action', () => {
    connected('DISCONNECTED', false)
    render(<MediaSourceDialog onHide={jest.fn()} onPick={jest.fn()} provider='INSTAGRAM' show />)
    expect(screen.getByText('Pide a quien administra el comercio que conecte la cuenta.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Conectar Instagram' })).toBeNull()
    expect(query).not.toHaveBeenCalled()
  })

  it.each([['EXPIRED', 'La conexión venció'], ['REVOKED', 'Se retiró el acceso']])('%s asks to connect again', (state, title) => {
    connected(state)
    render(<MediaSourceDialog onHide={jest.fn()} onPick={jest.fn()} provider='INSTAGRAM' show />)
    expect(screen.getByText(title)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Volver a conectar' })).toBeTruthy()
  })

  it('tells when the browser blocks the window', async () => {
    connected('DISCONNECTED')
    Object.defineProperty(window, 'open', { configurable: true, value: () => null })
    render(<MediaSourceDialog onHide={jest.fn()} onPick={jest.fn()} provider='INSTAGRAM' show />)
    fireEvent.click(screen.getByRole('button', { name: 'Conectar Instagram' }))
    expect(await screen.findByText(/Permite las ventanas emergentes/)).toBeTruthy()
    expect(mutate).not.toHaveBeenCalled()
  })
})

describe('downloadMediaAsset', () => {
  const signal = (): AbortSignal => new AbortController().signal

  it('sends session and store, and renews an expired session once', async () => {
    fetchMock.mockResolvedValueOnce(image('image/jpeg', 401)).mockResolvedValueOnce(image('image/png'))
    const file = await downloadMediaAsset('INSTAGRAM', '1', signal())
    expect(file.name).toBe('instagram-1.png')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0][1].headers).toEqual({ restaurant: 'store-1', Authorization: 'Bearer access' })
  })

  it('refuses what is not an image and keeps the message of the server', async () => {
    fetchMock.mockResolvedValueOnce(image('text/html'))
    await expect(downloadMediaAsset('INSTAGRAM', '1', signal())).rejects.toBeInstanceOf(MediaDownloadError)
    fetchMock.mockResolvedValueOnce(image('', 429))
    await expect(downloadMediaAsset('INSTAGRAM', '1', signal())).rejects.toThrow('Hay varias fotos descargándose.')
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(downloadMediaAsset('INSTAGRAM', '1', signal())).rejects.toThrow('Se perdió la conexión')
  })
})
