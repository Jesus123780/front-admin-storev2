import type { CSSProperties } from 'react'

import { BRAND_NAME } from '@/utils/brand'

import {
  DEMO_CART,
  DEMO_CART_TOTAL,
  DEMO_KPIS,
  DEMO_LABEL,
  DEMO_MOVEMENTS,
  DEMO_SALES_BARS,
  DEMO_STORE_NAME
} from '../../constants/demo'
import shared from '../../shared.module.css'
import { LandingIcon } from '../LandingIcon'
import styles from './styles.module.css'

const SIDEBAR_ICONS = ['IconGrid', 'IconSales', 'IconInventory', 'IconWallet', 'IconUser', 'IconChart'] as const
const FLOATING_GOODS = ['IconBread', 'IconDrink', 'IconShopping'] as const

/** Ilustración del panel de {BRAND_NAME} con datos ficticios. No consulta el backend. */
export const ProductPreview = () => (
  <figure className={styles.stage}>
    <figcaption className={shared.visuallyHidden}>
      Vista ilustrativa del panel de {BRAND_NAME} con ventas, caja y un ticket del punto de venta. {DEMO_LABEL}.
    </figcaption>

    {FLOATING_GOODS.map((icon, index) => (
      <span
        aria-hidden='true'
        className={styles.good}
        key={icon}
        style={{ '--good-index': index } as CSSProperties}
      >
        <LandingIcon icon={icon} size={22} />
      </span>
    ))}

    <div aria-hidden='true' className={styles.window}>
      <div className={styles.chrome}>
        <span className={styles.dots}><i /><i /><i /></span>
        <span className={styles.address}>{DEMO_STORE_NAME} · Panel</span>
        <span className={shared.demoTag}>{DEMO_LABEL}</span>
      </div>
      <div className={styles.body}>
        <nav className={styles.sidebar}>
          {SIDEBAR_ICONS.map((icon, index) => (
            <span className={index === 0 ? styles.sideActive : styles.sideItem} key={icon}>
              <LandingIcon icon={icon} size={16} />
            </span>
          ))}
        </nav>
        <div className={styles.main}>
          <div className={styles.kpis}>
            {DEMO_KPIS.map((kpi) => (
              <div className={styles.kpi} key={kpi.label}>
                <span className={styles.kpiLabel}>{kpi.label}</span>
                <strong className={styles.kpiValue}>{kpi.value}</strong>
                <span className={styles.kpiTrend}>{kpi.trend}</span>
              </div>
            ))}
          </div>
          <div className={styles.chartCard}>
            <div className={styles.chartHead}>
              <span>Ventas por hora</span>
              <span className={styles.chartLegend}>Hoy</span>
            </div>
            <div className={styles.bars}>
              {DEMO_SALES_BARS.map((height, index) => (
                <span
                  className={styles.bar}
                  key={`${height}-${index}`}
                  style={{ '--bar': height / 100, '--bar-index': index } as CSSProperties}
                />
              ))}
            </div>
          </div>
          <ul className={styles.movements}>
            {DEMO_MOVEMENTS.slice(0, 3).map((movement) => (
              <li key={movement.label}>
                <span className={movement.kind === 'in' ? styles.dotIn : styles.dotOut} />
                <span className={styles.movementLabel}>{movement.label}</span>
                <span className={styles.movementAmount}>
                  {movement.kind === 'in' ? '+' : '−'}{movement.amount}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>

    <div aria-hidden='true' className={styles.ticket}>
      <div className={styles.ticketHead}>
        <span>Nueva venta</span>
        <LandingIcon icon='IconBarcode' size={16} />
      </div>
      <ul className={styles.ticketLines}>
        {DEMO_CART.map((line) => (
          <li key={line.name}>
            <span>{line.quantity}× {line.name}</span>
            <span>{line.amount}</span>
          </li>
        ))}
      </ul>
      <div className={styles.ticketTotal}>
        <span>Total</span>
        <strong>{DEMO_CART_TOTAL}</strong>
      </div>
      <span className={styles.ticketPay}>Cobrar</span>
    </div>

    <div aria-hidden='true' className={styles.chipCash}>
      <span className={styles.livePulse} />
      Caja abierta · Turno mañana
    </div>
    <div aria-hidden='true' className={styles.chipStock}>
      <LandingIcon icon='IconWarning' size={14} />
      Stock bajo: Croissants
    </div>
  </figure>
)
