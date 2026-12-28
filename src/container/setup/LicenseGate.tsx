'use client'

import { useQuery } from '@apollo/client'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
 getGlobalStyle, Icon, Text 
} from 'pkg-components'
import {
 type ReactNode, useContext, useEffect, useState 
} from 'react'

import { SupportContact } from '../../components/SupportContact'
import { useAccess } from '../../context/AccessContext'
import { Context } from '../../context/Context'
import { onLicenseRequired } from '../../utils/license/licenseRequired'
import styles from './LicenseGate.module.css'
import { LICENSE_STATUS } from './queries'
import { PLANS_PATH, trialNoticeFlag } from './steps'
import {
 DAY_MS, finishingOpenWork, formatDate, LICENSE_POLL_MS, licensePollMs, type LicenseStatus, mustChoosePlan, planEnded, trialDaysLeft, trialNotice 
} from './subscription/subscription'

/** License of the active store; undefined while unknown (nothing is held back then: the backend decides). */
export const useStoreLicense = ({ skip }: { skip: boolean }): LicenseStatus | undefined => {
  const [pollInterval, setPollInterval] = useState(LICENSE_POLL_MS)
  const { data } = useQuery<{ licenseStatus: LicenseStatus }>(LICENSE_STATUS, {
    skip, fetchPolicy: 'cache-and-network', nextFetchPolicy: 'cache-first', pollInterval
  })
  const status = data?.licenseStatus
  const nextInterval = licensePollMs(status)
  useEffect(() => { setPollInterval(nextInterval) }, [nextInterval])
  return status
}

/** Choosing the plan, and creating or joining another store. */
const isOpenPath = (pathname: string): boolean =>
  [PLANS_PATH, '/merchant'].some(path => pathname === path || pathname.startsWith(`${path}/`))

/**
 * A store must have a plan (the free trial counts). Without one the owner always lands on /plans and the rest of the
 * team is told who can fix it. When the plan ended, or there is none but something was left open, the screens stay under
 * a notice: the backend rejects new work and still accepts charging and closing what was open.
 * During the free trial the owner sees the days left on every private screen but /plans, which already says it (public pages never mount this gate), and
 * is also told once on each sign-in (the flag is cleared by `queueSessionNotice`).
 */
export const LicenseGate = ({ idStore, children }: { idStore: string, children: ReactNode }) => {
  const pathname = usePathname() || '/'
  const router = useRouter()
  const { isOwner, ready } = useAccess()
  const { sendNotification } = useContext(Context)
  const status = useStoreLicense({ skip: !idStore || !ready })
  const held = mustChoosePlan(status) && !isOpenPath(pathname)
  const redirect = held && isOwner
  const notice = finishingOpenWork(status)
    ? 'Este comercio aún no tiene un plan. Termina de cobrar y cerrar lo que quedó abierto.'
    : planEnded(status) ? `${status?.message ?? 'El plan de este comercio terminó.'} Puedes consultar y cerrar lo que quedó abierto.` : null

  const trialLeft = isOwner ? trialDaysLeft(status, new Date()) : null
  const trialEnd = status?.entitledUntil ?? null
  const [, countAgain] = useState(0)

  // A till may stay all day on the same screen: the count is redone when the next day starts to run.
  useEffect(() => {
    if (trialLeft === null || !trialEnd) {return}
    const nextChange = Date.parse(trialEnd) - (trialLeft - 1) * DAY_MS - Date.now()
    const timer = setTimeout(() => { countAgain(count => count + 1) }, Math.max(nextChange, 0) + 1_000)
    return () => { clearTimeout(timer) }
  }, [trialEnd, trialLeft])

  useEffect(() => {
    if (redirect) {router.replace(PLANS_PATH)}
  }, [redirect, router])

  useEffect(() => {
    if (!status || !isOwner) {return}
    const flag = trialNoticeFlag(idStore)
    try {
      if (window.sessionStorage.getItem(flag) === '1') {return}
      // Also when there is nothing to announce: activating the trial later already says it.
      window.sessionStorage.setItem(flag, '1')
    } catch { return }
    const left = trialDaysLeft(status, new Date())
    if (left === null) {return}
    sendNotification({
      title: trialNotice(left),
      description: `Hasta el ${formatDate(status.entitledUntil)}. Elige tu plan cuando quieras en «Plan y pagos».`,
      backgroundColor: left === 1 ? 'warning' : 'success'
    })
  }, [idStore, isOwner, sendNotification, status])

  useEffect(() => onLicenseRequired(message => {
    sendNotification({ title: 'Este comercio necesita un plan', description: message, backgroundColor: 'warning' })
  }), [sendNotification])

  if (redirect) {
    return <p className={styles.opening} role='status'>Abriendo los planes…</p>
  }

  if (held) {
    return (
      <section className={styles.held} role='alert'>
        <Icon color={getGlobalStyle('--color-icons-primary')} icon='IconInfo' size={32} />
        <Text as='h2' font='bold' size='xl'>Este comercio aún no tiene un plan</Text>
        <p className={styles.muted}>
          El propietario debe iniciar sesión y activar la prueba gratis o elegir un plan. Después podrás trabajar con normalidad.
        </p>
        <SupportContact topic='el plan del comercio' />
      </section>
    )
  }

  return (
    <>
      {notice && pathname !== PLANS_PATH && (
        <div className={styles.ended} role='status'>
          <Icon color='currentColor' icon='IconInfo' size={18} />
          <span className={styles.ended_text}>{notice}</span>
          {isOwner ? <Link className={styles.link} href={PLANS_PATH}>Elegir un plan</Link> : <span>Avisa al propietario.</span>}
        </div>
      )}
      {trialLeft !== null && pathname !== PLANS_PATH && (
        <div className={`${styles.ended} ${trialLeft > 1 ? styles.trial : ''}`} role='status'>
          <Icon color='currentColor' icon='IconInfo' size={18} />
          <span className={styles.ended_text}>{trialNotice(trialLeft)}</span>
          <Link className={styles.link} href={PLANS_PATH}>Elegir un plan</Link>
        </div>
      )}
      {children}
    </>
  )
}
