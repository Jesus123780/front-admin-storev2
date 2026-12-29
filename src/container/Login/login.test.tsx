import {
    act,
    fireEvent,
    render,
    screen,
    waitFor
} from '@testing-library/react'
import React from 'react'

let Login: typeof import('./index').Login

beforeAll(() => {
    process.env.NEXT_PUBLIC_AUTH_BROKER_ENABLED = 'true'
    Login = require('./index').Login as typeof import('./index').Login
})

// Mocks
const mockSetSession = jest.fn()
jest.mock('next/navigation', () => ({
    useRouter: () => ({ push: jest.fn() }),
}))

// pkg-components se resuelve por su fuente (fuera de este proyecto). Lo
// mockeamos para aislar el login de la librería de UI.
jest.mock('pkg-components', () => {
    const React = require('react')
    return {
        __esModule: true,
        getGlobalStyle: () => '',
        ROUTES: { index: '/' },
        Text: ({ children }: any) => React.createElement('span', null, children),
        Column: ({ children }: any) => React.createElement('div', null, children),
        Icon: () => React.createElement('span', { 'data-test-id': 'icon' }),
        StatusTag: ({ label }: any) => React.createElement('span', null, label),
        LoadingButton: () => React.createElement('span', null, 'loading'),
        Button: ({ children, onClick, disabled, type }: any) =>
            React.createElement(
                'button',
                { onClick, disabled, type: type ?? 'button' },
                children
            ),
        GoogleLogin: ({ onSuccess, render }: any) => {
            const trigger = () =>
                onSuccess?.({
                    profileObj: {
                        name: 'Test User',
                        email: 'test@gmail.com',
                        familyName: 'User',
                        googleId: 'google-123',
                        imageUrl: 'https://example.com/picture.jpg',
                    },
                    tokenId: 'token-id',
                })
            if (typeof render === 'function') {
                return render({ onClick: trigger, disabled: false })
            }
            return React.createElement(
                'button',
                { type: 'button', onClick: trigger },
                'Continuar con Google'
            )
        },
    }
})

jest.mock('npm-pkg-hook', () => ({
    Cookies: {
        get: jest.fn(),
    },
    encryptSession: jest.fn((data) => `encrypted:${data}`),
    fetchJson: jest.fn(),
    isTokenExpired: jest.fn(),
    signOutAuth: jest.fn(() => Promise.resolve()),
    useLoading: () => ({
        loading: false,
        wrap: <T extends (...args: object[]) => unknown>(fn: T) => fn(),
        start: jest.fn(),
        stop: jest.fn(),
    }),
    useLogout: () => ({
        onClickLogout: jest.fn(),
    }),
    useRegisterDeviceUser: () => [jest.fn()],
    useSetSession: () => [mockSetSession],
}))

jest.mock('../../../apollo/getDeviceId', () => ({
    getDeviceId: jest.fn(() => Promise.resolve('a'.repeat(64))),
}))

jest.mock('../../utils/session/useSetSession', () => ({
    useSetSession: () => [mockSetSession]
}))

jest.mock('../../utils', () => ({
    decodeToken: jest.fn(() => ({
        name: 'Test User',
        email: 'test@gmail.com',
        sub: 'subid',
        picture: 'https://example.com/picture.jpg',
    })),
    getUserFromToken: jest.fn(() => Promise.resolve({ message: '' })),
}))

jest.mock('./styles.module.css', () => ({
    container: 'container',
    card: 'card',
    form_login: 'form_login',
    btn_close: 'btn_close',
}))

const mockSetAlertBox = jest.fn()
const mockSendNotification = jest.fn()

import { AppContextState, Context } from '../../context/Context'

const renderLogin = (contextOverrides: Partial<AppContextState> = {}, props = {}) => {
    return render(
        <Context.Consumer>
            {defaults => (
                <Context.Provider value={{
                    ...defaults,
                    setAlertBox: mockSetAlertBox,
                    sendNotification: mockSendNotification,
                    ...contextOverrides
                }}>
                    <Login {...props} />
                </Context.Provider>
            )}
        </Context.Consumer>
    )
}

describe('Login', () => {
    beforeEach(() => {
        jest.clearAllMocks()
        sessionStorage.clear()

        // 🔒 Mock seguro de globalThis.location para evitar crash de jsdom
        if (Object.getOwnPropertyDescriptor(globalThis, 'location')?.configurable) {
            Object.defineProperty(globalThis, 'location', {
                writable: true,
                value: {
                    origin: 'http://localhost',
                    href: 'http://localhost/',
                    assign: jest.fn(),
                    replace: jest.fn(),
                },
            })
        }

        process.env.NEXT_PUBLIC_URL_BACK_SERVER = 'http://localhost'
        process.env.NEXT_PUBLIC_SESSION_NAME = 'session_name'
        process.env.NEXT_PUBLIC_CLIENT_ID_LOGIN_GOOGLE = 'client_id_123'
    })

    it('renders login form', () => {
        const { getByText } = renderLogin({}, {
            googleLoaded: true,
        })

        expect(document.querySelector('.card')).toBeInTheDocument()
        expect(getByText('¡Falta poco para iniciar tus ventas!')).toBeInTheDocument()
        expect(getByText('¿Cómo deseas continuar?')).toBeInTheDocument()
        // El botón de Google es la única vía de acceso en web.
        expect(getByText('Continuar con Google')).toBeInTheDocument()
    })


    it('starts central OIDC and completes the session through the local backend', async () => {
        const replace = jest.fn()
        const close = jest.fn()
        const popup = { location: { replace }, close }
        window.open = jest.fn(() => popup as unknown as Window)
        replace.mockImplementation(() => {
            // The broker returns the short-lived signed assertion via
            // postMessage; it no longer exposes a polling/browserState API.
            queueMicrotask(() => {
                const event = new MessageEvent('message', {
                    origin: 'https://auth-broker-service.vercel.app',
                    data: {
                        type: 'auth-broker-result',
                        transactionId: 'a5c2f9f0-a645-4ed3-9c7b-42c386901cf9',
                        status: 'success',
                        assertion: 'signed-broker-assertion'
                    }
                })
                Object.defineProperty(event, 'source', { value: popup })
                window.dispatchEvent(event)
            })
        })
        const fetchMock = jest.fn()
        const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
        Object.defineProperty(globalThis, 'fetch', {
            configurable: true, writable: true, value: fetchMock
        })
        fetchMock
            .mockResolvedValueOnce({
                ok: true,
                status: 201,
                json: async () => ({
                    success: true,
                    data: {
                        transactionId: 'a5c2f9f0-a645-4ed3-9c7b-42c386901cf9',
                        authorizationUrl: 'https://auth-broker-service.vercel.app/authorize/a5c2f9f0-a645-4ed3-9c7b-42c386901cf9?state=sealed-state'
                    }
                })
            } as Response)
            .mockResolvedValueOnce({
                ok: true,
                status: 200,
                json: async () => ({
                    success: true,
                    data: {
                        user: { id: '1' }, token: 'local-session-token',
                        store: { idStore: 'store1' }
                    }
                })
            } as Response)
        renderLogin()

        fireEvent.click(screen.getByRole('button', { name: 'Continuar con Google' }))

        await waitFor(() => expect(replace).toHaveBeenCalledWith(
            'https://auth-broker-service.vercel.app/authorize/a5c2f9f0-a645-4ed3-9c7b-42c386901cf9?state=sealed-state'
        ))
        await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
        await waitFor(() => expect(mockSetSession).toHaveBeenCalledWith(expect.objectContaining({
            cookies: expect.arrayContaining([expect.objectContaining({ name: 'session', value: 'local-session-token' })])
        })))
        expect(fetchMock).toHaveBeenNthCalledWith(1, 'http://localhost/api/auth/identity/start', expect.objectContaining({
            method: 'POST', credentials: 'include',
            body: JSON.stringify({ deviceId: 'a'.repeat(64), purpose: 'LOGIN' })
        }))
        expect(fetchMock).toHaveBeenNthCalledWith(2, 'http://localhost/api/auth/identity/complete', expect.objectContaining({
            method: 'POST', credentials: 'include',
            body: JSON.stringify({ transactionId: 'a5c2f9f0-a645-4ed3-9c7b-42c386901cf9', assertion: 'signed-broker-assertion' })
        }))
        consoleError.mockRestore()
    })

    it('redirige a vincular el dispositivo sin notificar un error genérico', async () => {
        const replace = jest.fn()
        const popup = { location: { replace }, close: jest.fn() }
        window.open = jest.fn(() => popup as unknown as Window)
        replace.mockImplementation(() => {
            queueMicrotask(() => {
                const event = new MessageEvent('message', {
                    origin: 'https://auth-broker-service.vercel.app',
                    data: { type: 'auth-broker-result', transactionId: 'a5c2f9f0-a645-4ed3-9c7b-42c386901cf9', status: 'success', assertion: 'signed-broker-assertion' }
                })
                Object.defineProperty(event, 'source', { value: popup })
                window.dispatchEvent(event)
            })
        })
        const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
        const fetchMock = jest.fn()
        Object.defineProperty(globalThis, 'fetch', { configurable: true, writable: true, value: fetchMock })
        fetchMock
            .mockResolvedValueOnce({
                ok: true,
                status: 201,
                json: async () => ({ success: true, data: {
                    transactionId: 'a5c2f9f0-a645-4ed3-9c7b-42c386901cf9',
                    authorizationUrl: 'https://auth-broker-service.vercel.app/authorize/a5c2f9f0-a645-4ed3-9c7b-42c386901cf9?state=sealed-state'
                } })
            } as Response)
            .mockResolvedValueOnce({
                ok: false,
                status: 403,
                json: async () => ({ success: false, code: 'DEVICE_NOT_PAIRED', error: 'Dispositivo no vinculado' })
            } as Response)
        renderLogin()
        fireEvent.click(screen.getByRole('button', { name: 'Continuar con Google' }))
        await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
        await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
        expect(mockSendNotification).not.toHaveBeenCalledWith(expect.objectContaining({ backgroundColor: 'error' }))
        expect(mockSetSession).not.toHaveBeenCalled()
        consoleError.mockRestore()
    })

    it('ignora resultados Electron de otras transacciones', async () => {
        let resultListener: ((event: unknown, payload?: unknown) => void) | undefined
        const ipc = {
            invoke: jest.fn(async (channel: string) => channel === 'auth-broker:prepare'
                ? { callbackUrl: 'http://127.0.0.1:43210/auth-broker-callback', callbackSecret: 'c'.repeat(48) }
                : undefined),
            on: jest.fn((_channel: string, listener: (event: unknown, payload?: unknown) => void) => { resultListener = listener }),
            removeListener: jest.fn()
        }
        Object.defineProperty(window, 'electron', { configurable: true, value: { ipcRenderer: ipc } })
        const fetchMock = jest.fn()
        Object.defineProperty(globalThis, 'fetch', { configurable: true, writable: true, value: fetchMock })
        fetchMock
            .mockResolvedValueOnce({
                ok: true,
                status: 201,
                json: async () => ({ success: true, data: {
                    transactionId: 'wanted-transaction',
                    authorizationUrl: 'https://auth-broker-service.vercel.app/authorize/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa?state=state'
                } })
            } as Response)
            .mockResolvedValueOnce({
                ok: false,
                status: 400,
                json: async () => ({ success: false, error: 'test stop before redirect' })
            } as Response)
        renderLogin({ isElectron: true })
        fireEvent.click(screen.getByRole('button', { name: 'Continuar con Google' }))
        await waitFor(() => expect(ipc.invoke).toHaveBeenCalledWith('auth-broker:open', expect.any(String)))

        act(() => resultListener?.({}, { transactionId: 'other-transaction', status: 'success', assertion: 'foreign-assertion' }))
        expect(fetchMock).toHaveBeenCalledTimes(1)

        act(() => resultListener?.({}, { transactionId: 'wanted-transaction', status: 'success', assertion: 'valid-assertion' }))
        await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
        expect(fetchMock).toHaveBeenNthCalledWith(2, 'http://localhost/api/auth/identity/complete', expect.objectContaining({
            body: JSON.stringify({ transactionId: 'wanted-transaction', assertion: 'valid-assertion' })
        }))
    })

    it('renders the Google sign-in button in the web app', () => {
        renderLogin({ isElectron: false })

        expect(screen.getByText('Continuar con Google')).toBeInTheDocument()
    })

    it('avisa si se bloquea la ventana sin repetir el mensaje en AlertBox', () => {
        window.open = jest.fn(() => null)
        renderLogin()
        fireEvent.click(screen.getByRole('button', { name: 'Continuar con Google' }))
        expect(mockSendNotification).toHaveBeenCalledWith(expect.objectContaining({
            description: expect.stringContaining('ventanas emergentes')
        }))
        expect(mockSetAlertBox).not.toHaveBeenCalled()
    })

    it('descarta el enlace de una invitación que ya no sirve y el siguiente intento es un ingreso normal', async () => {
        window.history.pushState({}, '', '/login?next=%2Finvitation%2Fdead.token')
        const replaceState = jest.spyOn(window.history, 'replaceState')
        const popup = { closed: false, close: jest.fn(), location: { replace: jest.fn() } }
        window.open = jest.fn(() => popup as unknown as Window)
        const start = jest.fn().mockResolvedValue({
            ok: false, status: 400, headers: { get: () => null },
            json: async () => ({ success: false, code: 'INVITATION_INVALID', error: 'La invitación no es válida.' })
        })
        Object.defineProperty(globalThis, 'fetch', { configurable: true, writable: true, value: start })
        try {
            renderLogin()
            fireEvent.click(screen.getByRole('button', { name: 'Continuar con Google' }))
            await waitFor(() => expect(mockSendNotification).toHaveBeenCalledWith(expect.objectContaining({
                backgroundColor: 'error',
                description: expect.stringContaining('Este enlace de invitación ya no sirve')
            })))
            expect(JSON.parse(start.mock.calls[0][1].body)).toEqual(expect.objectContaining({ purpose: 'INVITATION', invitationToken: 'dead.token' }))
            expect(replaceState).toHaveBeenCalledWith(window.history.state, '', '/login')
            expect(window.location.search).toBe('')

            await waitFor(() => expect(screen.getByRole('button', { name: 'Continuar con Google' })).toBeEnabled())
            fireEvent.click(screen.getByRole('button', { name: 'Continuar con Google' }))
            await waitFor(() => expect(start).toHaveBeenCalledTimes(2))
            const retry = JSON.parse(start.mock.calls[1][1].body)
            expect(retry.purpose).toBe('LOGIN')
            expect(retry.invitationToken).toBeUndefined()
        } finally {
            replaceState.mockRestore()
            window.history.replaceState({}, '', '/')
        }
    })

    it('libera el botón y avisa una sola vez si se cierra Google antes de responder', async () => {
        const popup = { closed: false, close: jest.fn(), location: { replace: jest.fn() } }
        window.open = jest.fn(() => popup as unknown as Window)
        const start = jest.fn().mockResolvedValue({
            ok: true, status: 200,
            json: async () => ({ data: { transactionId: 'test-id', authorizationUrl: 'https://example.org/start' } })
        })
        Object.defineProperty(globalThis, 'fetch', { configurable: true, writable: true, value: start })
        renderLogin()
        fireEvent.click(screen.getByRole('button', { name: 'Continuar con Google' }))
        await waitFor(() => expect(popup.location.replace).toHaveBeenCalled())
        popup.closed = true
        await waitFor(() => expect(mockSendNotification).toHaveBeenCalledWith(expect.objectContaining({
            title: 'Ingreso cancelado'
        })), { timeout: 2500 })
        expect(mockSendNotification).toHaveBeenCalledTimes(2)
        expect(screen.getByRole('button', { name: 'Continuar con Google' })).toBeEnabled()
        expect(mockSetSession).not.toHaveBeenCalled()
        expect(start).toHaveBeenCalledTimes(1)
    })

    it('shows the Google cooldown and enables sign-in when it expires', async () => {
        jest.useFakeTimers()
        const close = jest.fn()
        window.open = jest.fn(() => ({ close }) as unknown as Window)
        const fetchMock = jest.fn().mockResolvedValue({
            ok: false,
            status: 429,
            json: async () => ({ retryAfterSeconds: 313 })
        })
        Object.defineProperty(globalThis, 'fetch', {
            configurable: true, writable: true, value: fetchMock
        })

        try {
            renderLogin()
            const google = screen.getByRole('button', { name: 'Continuar con Google' })
            fireEvent.click(google)

            expect(await screen.findByRole('timer')).toHaveTextContent('5:13')
            expect(google).toBeDisabled()
            expect(mockSendNotification).toHaveBeenCalledWith(expect.objectContaining({ title: 'Demasiados intentos' }))
            expect(close).toHaveBeenCalledTimes(1)
            fireEvent.click(google)
            expect(fetchMock).toHaveBeenCalledTimes(1)

            act(() => { jest.advanceTimersByTime(1000) })
            expect(screen.getByRole('timer')).toHaveTextContent('5:12')

            act(() => { jest.advanceTimersByTime(312_000) })
            expect(screen.queryByRole('timer')).not.toBeInTheDocument()
            expect(google).toBeEnabled()
        } finally {
            jest.useRealTimers()
        }
    })

    describe('documentos legales', () => {
        // La publicación en GitHub ejecuta estas pruebas con las direcciones reales puestas.
        const { NEXT_PUBLIC_TERMS_URL: terms, NEXT_PUBLIC_PRIVACY_URL: privacy } = process.env
        const setLinks = (termsUrl?: string, privacyUrl?: string) => {
            for (const [name, value] of [['NEXT_PUBLIC_TERMS_URL', termsUrl], ['NEXT_PUBLIC_PRIVACY_URL', privacyUrl]] as const) {
                if (value === undefined) {delete process.env[name]} else {process.env[name] = value}
            }
        }
        afterEach(() => setLinks(terms, privacy))

        it('publicados: enlaza los dos documentos', () => {
            setLinks('https://sitio.co/terminos', 'https://sitio.co/privacidad')
            renderLogin()
            expect(screen.getByRole('link', { name: 'Términos y Condiciones' })).toHaveAttribute('href', 'https://sitio.co/terminos')
            expect(screen.getByRole('link', { name: 'Política de Privacidad' })).toHaveAttribute('href', 'https://sitio.co/privacidad')
        })

        it('sin documentos publicados no afirma que se aceptan y ofrece soporte', () => {
            setLinks()
            renderLogin()
            expect(screen.queryByText(/Al continuar, aceptas/)).not.toBeInTheDocument()
            expect(screen.getByText(/no están publicados/)).toBeInTheDocument()
            expect(screen.getByRole('complementary', { name: 'Soporte' })).toBeInTheDocument()
        })
    })
})
