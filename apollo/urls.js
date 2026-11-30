'use client'

export const URL_BASE = `${process.env.URL_BACK_SERVER}/api/`
export const URL_BASE_WS = '/api/'
// Same backend as the rest of the app (it was hard-coded to localhost:4000,
// wrong in production and for isolated E2E backends).
const BACKEND_BASE = `${(process.env.NEXT_PUBLIC_URL_BACK_SERVER || 'http://localhost:4000').replace(/\/+$/, '')}/`
export const URL_ADMIN_SERVER = BACKEND_BASE
export const URL_ADMIN = BACKEND_BASE
export const CLIENT_URL_BASE = process.env.MAIN_URL_BASE
export const URL_BASE_ADMIN_MASTER = 'http://localhost:3003/api/'
