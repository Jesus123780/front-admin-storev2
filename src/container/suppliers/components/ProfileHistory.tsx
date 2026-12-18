import type { ThirdPartyTaxProfile } from 'npm-pkg-hook'
import { Text } from 'pkg-components'

import styles from '../styles.module.css'

const yes = (value: boolean): string => (value ? 'Sí' : 'No')

/** Historial de responsabilidades tributarias: append-only, cada versión con su vigencia. */
export const ProfileHistory = ({ profiles }: { profiles: ThirdPartyTaxProfile[] }) => {
  if (!profiles.length) {return null}
  return (
    <div className={styles.history}>
      <Text as='h4' size='md' weight='bold'>Historial tributario</Text>
      <table className={styles.table}>
        <thead>
          <tr><th>Vigencia</th><th>IVA</th><th>INC</th><th>Gran contr.</th><th>Autorret.</th><th>SIMPLE</th><th>Motivo</th></tr>
        </thead>
        <tbody>
          {profiles.map(profile => (
            <tr key={profile.id}>
              <td>{profile.validFrom} → {profile.validTo ?? 'vigente'}</td>
              <td>{yes(profile.vatResponsible)}</td>
              <td>{yes(profile.incResponsible)}</td>
              <td>{yes(profile.largeTaxpayer)}</td>
              <td>{yes(profile.selfWithholder)}</td>
              <td>{yes(profile.simpleRegime)}</td>
              <td>{profile.reason}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
