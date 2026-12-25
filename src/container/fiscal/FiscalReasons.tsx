import Link from 'next/link'
import type { FiscalReason } from 'npm-pkg-hook'

import styles from './fiscal.module.css'
import { fixLink } from './presentation'

/** Motivos por los que no hay documento, cada uno con la pantalla donde se corrige si la hay. */
export const FiscalReasons = ({ reasons, canConfigure }: { reasons: readonly FiscalReason[], canConfigure: boolean }) => reasons.length === 0 ? null : (
  <ul className={styles.reasons}>
    {reasons.map((reason, index) => {
      const link = fixLink(reason.code)
      return (
        <li key={`${reason.code}-${index}`}>
          {reason.message}
          {link && (link.href.startsWith('/configuration') ? canConfigure : true) && <> <Link className={styles.link} href={link.href}>{link.label}</Link></>}
        </li>
      )
    })}
  </ul>
)
