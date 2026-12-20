import type { ThirdPartyTaxProfile } from 'npm-pkg-hook'

import { TAX_FLAG_LABELS } from '../form'
import styles from '../SupplierForm.module.css'

/** validTo es el primer día de la siguiente versión. Puede haber vigencias futuras. */
export const ProfileHistory = ({ profiles }: { profiles: ThirdPartyTaxProfile[] }) => {
  if (!profiles.length) {return null}
  return (
    <details className={styles.history}>
      <summary>Historial tributario ({profiles.length})</summary>
      {profiles.map(profile => (
        <div className={styles.version} key={profile.id}>
          <strong>Desde {profile.validFrom}{profile.validTo && ` · hasta antes del ${profile.validTo}`}</strong>
          <span>{TAX_FLAG_LABELS.filter(flag => profile[flag.key]).map(flag => flag.label).join(' · ') || 'Sin responsabilidades marcadas'}</span>
          <span className={styles.hint}>{profile.reason}</span>
        </div>
      ))}
    </details>
  )
}
