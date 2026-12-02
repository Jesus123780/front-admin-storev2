'use client'

import Link from 'next/link'
import { getGlobalStyle, Icon } from 'pkg-components'
import { useEffect, useState } from 'react'

import { withNext } from '../../utils/session/nextPath'
import styles from './AuthNextSteps.module.css'

interface Props {
  /** Destino de invitación pendiente (ya validado con safeNextPath). */
  next: string | null
  /** Texto del enlace principal. */
  primaryLabel?: string
  /** Resalta el primer enlace como acción principal. */
  emphasize?: boolean
}

interface Step {
  href: string
  icon: string
  label: string
  primary?: boolean
}

/**
 * Enlaces explícitos para retomar el ingreso. En Electron no hay barra de
 * direcciones ni botón "atrás", y el enlace del correo suele abrirse en el
 * navegador del sistema: sin estos accesos el empleado queda sin salida.
 */
export const AuthNextSteps = ({ next, primaryLabel = 'Ingresar con mi contraseña', emphasize = true }: Props) => {
  const [inDesktopApp, setInDesktopApp] = useState(true)

  useEffect(() => {
    setInDesktopApp(typeof window !== 'undefined' && 'electron' in window)
  }, [])

  const steps: Step[] = [
    {
      href: next ? withNext('/login/password', next) : '/login/password',
      icon: 'IconLock',
      label: next ? 'Ingresar y continuar con mi invitación' : primaryLabel,
      primary: emphasize
    },
    { href: '/login/qr', icon: 'IconQrCode', label: 'Ingresar con código QR' },
    { href: '/login', icon: 'IconArrowLeft', label: 'Ver todas las opciones de ingreso' }
  ]

  return (
    <nav aria-label='Siguientes pasos' className={styles.steps}>
      {!inDesktopApp && (
        <p className={styles.hint} role='note'>
          <Icon color={getGlobalStyle('--color-icons-info')} icon='IconInfo' size={14} />
          ¿Usas la aplicación de escritorio? Vuelve a ella e ingresa con tu nueva contraseña; esta pestaña ya la puedes cerrar.
        </p>
      )}
      {steps.map(step => (
        <Link
          className={step.primary ? styles.step_primary : styles.step}
          href={step.href}
          key={step.href}
        >
          <Icon
            color={step.primary ? getGlobalStyle('--color-base-white') : getGlobalStyle('--color-icons-gray')}
            icon={step.icon}
            size={18}
          />
          <span>{step.label}</span>
        </Link>
      ))}
    </nav>
  )
}
