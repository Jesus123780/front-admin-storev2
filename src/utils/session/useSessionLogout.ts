'use client'

import { useLogout } from 'npm-pkg-hook'
import { useCallback, useContext } from 'react'

import { Context } from '../../context/Context'
import { clearSessionNotice, queueSessionNotice } from './sessionNotice'

/** Redirects can unload this document before the logout promise settles. */
export function useSessionLogout() {
  const { sendNotification } = useContext(Context)
  const { onClickLogout } = useLogout({
    setAlertBox: () => {
      clearSessionNotice()
      sendNotification({
        title: 'No se pudo completar el cierre de sesión',
        description: 'Comprueba tu conexión y vuelve a intentarlo.',
        backgroundColor: 'error'
      })
    }
  })
  return useCallback(async (params?: Parameters<typeof onClickLogout>[0]) => {
    if (params?.redirect !== false) {queueSessionNotice('logout')}
    await onClickLogout(params)
  }, [onClickLogout])
}
