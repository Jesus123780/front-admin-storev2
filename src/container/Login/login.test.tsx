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

const defaultContext: AppContextState = {
    setAlertBox: mockSetAlertBox,
    isElectron: false,
    sendNotification: mockSendNotification,
    authData: null,
    collapsed: false,
    countPedido: 0,
    error: null,
    googleLoaded: false,
    loading: false,
    menu: [],
    notification: null,
    setAuthData: jest.fn(),
    setCollapsed: jest.fn(),
    setCountPedido: jest.fn(),
    setError: jest.fn(),
    setGoogleLoaded: jest.fn(),
    setLoading: jest.fn(),
    setMenu: jest.fn(),
    setNotification: jest.fn(),
    setUser: jest.fn(),
    user: null,
}

const renderLogin = (contextOverrides = {}, props = {}) => {
    return render(
        <Context.Provider
            value={{
                ...defaultContext,
                ...contextOverrides,
            }}
        >
            <Login {...props} />
        </Context.Provider>
    )
}

describe('Login', () => {
    beforeEach(() => {
        jest.clearAllMocks()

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

    it('renders the Google sign-in button in the web app', () => {
        renderLogin({ isElectron: false })

        expect(screen.getByText('Continuar con Google')).toBeInTheDocument()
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
})
