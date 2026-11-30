import { Icon } from 'pkg-components'
import React from 'react'

import styles from '../index.module.css'

const BENEFITS = [
  'Recibe y gestiona tus pedidos desde un solo panel',
  'Controla tu inventario y stock por producto',
  'Registra pagos en efectivo, tarjeta y transferencia',
  'Reportes de ventas y cierre de caja para decidir mejor',
  'Invita a tu equipo con roles y permisos'
]

/** Panel de valor (desktop): refuerza el porqué mientras el usuario completa el registro. */
export const MerchantAside = () => (
  <aside className={styles.aside} aria-label='Beneficios de registrar tu tienda'>
    <span className={styles.asideEyebrow}>
      <Icon icon='time' size={14} color='currentColor' style={{ cursor: 'inherit', flexShrink: 0 }} /> Listo en ~3 minutos
    </span>
    <h1 className={styles.asideTitle}>Administra y haz crecer tu negocio</h1>
    <p className={styles.asideLead}>
      Completa estos 5 pasos una sola vez. Guardamos tu progreso automáticamente:
      si sales, retomas justo donde quedaste.
    </p>
    <ul className={styles.benefits}>
      {BENEFITS.map(b => (
        <li key={b} className={styles.benefit}>
          <span className={styles.benefitIcon} aria-hidden>
            <Icon icon='IconMiniCheck' size={11} color='currentColor' style={{ cursor: 'inherit', flexShrink: 0 }} />
          </span>
          <span>{b}</span>
        </li>
      ))}
    </ul>
    <div className={styles.needs}>
      <strong>Ten a la mano</strong>
      <ul>
        <li>Tu cédula o NIT</li>
        <li>Tu RUT (para la actividad económica)</li>
        <li>La dirección de tu tienda</li>
      </ul>
    </div>
    <div className={styles.trust}>
      <span><Icon icon='IconLock' size={14} color='currentColor' style={{ cursor: 'inherit', flexShrink: 0 }} /> Datos cifrados</span>
      <span><Icon icon='IconShield' size={14} color='currentColor' style={{ cursor: 'inherit', flexShrink: 0 }} /> Protegidos según Ley 1581 de 2012</span>
    </div>
  </aside>
)

/** Versión compacta para móvil. */
export const MerchantMobileBanner = () => (
  <div className={styles.mobileBanner}>
    <strong>Crea tu tienda en ~3 minutos</strong>
    <span>Guardamos tu progreso automáticamente.</span>
  </div>
)
