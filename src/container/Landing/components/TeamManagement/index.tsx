import {
 DEMO_LABEL, DEMO_PERMISSIONS, DEMO_TEAM 
} from '../../constants/demo'
import shared from '../../shared.module.css'
import { LandingIcon } from '../LandingIcon'
import { Reveal } from '../Reveal'
import styles from './styles.module.css'

const TEAM_POINTS = [
  { icon: 'IconSendMessage', title: 'Invitaciones', text: 'Suma personas a tu comercio con una invitación; aceptan y empiezan a trabajar.' },
  { icon: 'IconShield', title: 'Roles a tu medida', text: 'Agrupa permisos en roles como cajero, bodega o administración.' },
  { icon: 'IconFingerPrint', title: 'Acceso solo a lo autorizado', text: 'Cada empleado ve únicamente las secciones que su rol permite.' }
] as const

export const TeamManagement = () => (
  <section aria-labelledby='team-title' className={shared.section} id='equipo'>
    <div className={`${shared.container} ${styles.layout}`}>
      <Reveal className={styles.visualWrap}>
        <figure className={styles.visual}>
          <figcaption className={shared.visuallyHidden}>
            Ilustración de una matriz de roles y permisos por empleado. {DEMO_LABEL}.
          </figcaption>
          <div aria-hidden='true' className={styles.matrix}>
            <div className={styles.matrixHead}>
              <span>Roles y permisos</span>
              <span className={shared.demoTag}>{DEMO_LABEL}</span>
            </div>
            <div className={styles.table}>
              <span className={styles.corner} />
              {DEMO_PERMISSIONS.map((permission) => (
                <span className={styles.colHead} key={permission}>{permission}</span>
              ))}
              {DEMO_TEAM.map((member) => (
                <div className={styles.row} key={member.name}>
                  <span className={styles.member}>
                    <span className={styles.avatar}>{member.initials}</span>
                    <span>
                      <strong>{member.name}</strong>
                      <span className={styles.role}>{member.role}</span>
                    </span>
                  </span>
                  {DEMO_PERMISSIONS.map((permission) => {
                    const allowed = (member.access as readonly string[]).includes(permission)
                    return (
                      <span className={styles.cell} data-allowed={allowed} key={permission}>
                        {allowed
                          ? <LandingIcon icon='IconMiniCheck' size={12} />
                          : <span className={styles.dash} />}
                      </span>
                    )
                  })}
                </div>
              ))}
            </div>
          </div>
          <div aria-hidden='true' className={styles.invite}>
            <span className={styles.inviteIcon}><LandingIcon icon='IconPlusUser' size={18} /></span>
            <span>
              <strong>Invitación enviada</strong>
              <span className={styles.role}>Rol asignado: Cajero</span>
            </span>
          </div>
        </figure>
      </Reveal>

      <Reveal className={styles.copy} delay={100}>
        <p className={shared.eyebrow}>Equipo</p>
        <h2 className={shared.title} id='team-title'>Administra tu equipo con permisos claros</h2>
        <p className={shared.lead}>
          Tú decides quién vende, quién maneja la caja y quién administra el inventario. Sin
          contraseñas compartidas ni accesos de más.
        </p>
        <ul className={styles.points}>
          {TEAM_POINTS.map((point) => (
            <li key={point.title}>
              <span className={shared.iconBadge}><LandingIcon icon={point.icon} size={20} /></span>
              <span>
                <strong className={styles.pointTitle}>{point.title}</strong>
                <span className={styles.pointText}>{point.text}</span>
              </span>
            </li>
          ))}
        </ul>
      </Reveal>
    </div>
  </section>
)
