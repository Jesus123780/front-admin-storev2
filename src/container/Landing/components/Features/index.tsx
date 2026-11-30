import type { CSSProperties, ReactNode } from 'react'

import { MORE_CAPABILITIES } from '../../constants/content'
import {
  DEMO_CART_TOTAL,
  DEMO_ORDERS,
  DEMO_PRODUCTS,
  DEMO_REPORT_SPLIT,
  DEMO_STOCK,
  DEMO_TEAM
} from '../../constants/demo'
import shared from '../../shared.module.css'
import { LandingIcon } from '../LandingIcon'
import { Reveal } from '../Reveal'
import styles from './styles.module.css'

interface BentoCardProps {
  readonly area: string
  readonly icon: string
  readonly title: string
  readonly description: string
  readonly children: ReactNode
  readonly delay?: number
}

const BentoCard = ({ area, icon, title, description, children, delay = 0 }: BentoCardProps) => (
  <Reveal className={styles[area]} delay={delay}>
    <article className={styles.card}>
      <div className={styles.cardCopy}>
        <span className={shared.iconBadge}><LandingIcon icon={icon} size={20} /></span>
        <h3 className={styles.cardTitle}>{title}</h3>
        <p className={styles.cardText}>{description}</p>
      </div>
      <div aria-hidden='true' className={styles.visual}>{children}</div>
    </article>
  </Reveal>
)

const donutStyle = (): CSSProperties => {
  const [cash, card] = DEMO_REPORT_SPLIT
  return {
    '--split-a': `${cash.share}%`,
    '--split-b': `${cash.share + card.share}%`
  } as CSSProperties
}

export const Features = () => (
  <section aria-labelledby='features-title' className={shared.section} id='funcionalidades'>
    <div className={shared.container}>
      <Reveal className={shared.sectionHeader}>
        <p className={shared.eyebrow}>Funcionalidades</p>
        <h2 className={shared.title} id='features-title'>
          Todo lo que necesitas para administrar tu negocio
        </h2>
        <p className={shared.lead}>
          Ventas, existencias, dinero y personas conectados entre sí. Cada venta mueve el
          inventario, alimenta la caja y queda en tus reportes.
        </p>
      </Reveal>

      <div className={styles.bento}>
        <BentoCard
          area='pos'
          description='Busca, escanea y cobra en segundos con efectivo, tarjeta o transferencia.'
          icon='IconSales'
          title='Punto de venta'
        >
          <div className={styles.posGrid}>
            {DEMO_PRODUCTS.map((product, index) => (
              <span className={index === 0 ? styles.posTileActive : styles.posTile} key={product.name}>
                <LandingIcon icon={product.icon} size={18} />
                <span className={styles.posName}>{product.name}</span>
                <span className={styles.posPrice}>{product.price}</span>
              </span>
            ))}
          </div>
          <div className={styles.posCheckout}>
            <span className={styles.posScan}>
              <LandingIcon icon='IconBarcode' size={16} />
              Escaneo activo
            </span>
            <span className={styles.posTotal}>
              3 productos · <strong>{DEMO_CART_TOTAL}</strong>
            </span>
            <span className={styles.posCharge}>Cobrar</span>
          </div>
        </BentoCard>

        <BentoCard
          area='inventory'
          delay={80}
          description='Existencias al día y alertas antes de que algo se agote.'
          icon='IconInventory'
          title='Inventario'
        >
          <ul className={styles.stockList}>
            {DEMO_STOCK.map((item) => (
              <li key={item.name}>
                <span className={styles.stockRow}>
                  <span>{item.name}</span>
                  <span className={item.level < 20 ? styles.stockLow : styles.stockOk}>{item.level}%</span>
                </span>
                <span className={styles.stockTrack}>
                  <span
                    className={item.level < 20 ? styles.stockFillLow : styles.stockFill}
                    style={{ '--level': item.level / 100 } as CSSProperties}
                  />
                </span>
              </li>
            ))}
          </ul>
        </BentoCard>

        <BentoCard
          area='finance'
          delay={120}
          description='Ingresos, egresos y cierres de caja que cuadran.'
          icon='IconWallet'
          title='Finanzas'
        >
          <div className={styles.financeCard}>
            <span className={styles.financeLabel}>Balance de la semana</span>
            <strong className={styles.financeValue}>$4.812.300</strong>
            <svg className={styles.spark} preserveAspectRatio='none' viewBox='0 0 120 40'>
              <path className={styles.sparkArea} d='M0 34 L15 28 L30 30 L45 20 L60 24 L75 14 L90 18 L105 8 L120 10 L120 40 L0 40 Z' />
              <path className={styles.sparkLine} d='M0 34 L15 28 L30 30 L45 20 L60 24 L75 14 L90 18 L105 8 L120 10' pathLength={1} />
            </svg>
          </div>
        </BentoCard>

        <BentoCard
          area='team'
          delay={80}
          description='Invita a tu equipo y define qué puede hacer cada persona.'
          icon='IconUser'
          title='Empleados'
        >
          <ul className={styles.teamList}>
            {DEMO_TEAM.map((member) => (
              <li key={member.name}>
                <span className={styles.avatar}>{member.initials}</span>
                <span className={styles.teamName}>{member.name}</span>
                <span className={styles.rolePill}>{member.role}</span>
              </li>
            ))}
          </ul>
        </BentoCard>

        <BentoCard
          area='orders'
          delay={120}
          description='Sigue cada pedido desde que entra hasta que se entrega.'
          icon='IconTicket'
          title='Pedidos'
        >
          <ol className={styles.pipeline}>
            {DEMO_ORDERS.map((order, index) => (
              <li data-step={index} key={order.id}>
                <span className={styles.orderId}>{order.id}</span>
                <span className={styles.orderStatus}>{order.status}</span>
              </li>
            ))}
          </ol>
        </BentoCard>

        <BentoCard
          area='reports'
          delay={160}
          description='Ventas diarias y mensuales, métodos de pago y tendencias.'
          icon='IconChart'
          title='Reportes'
        >
          <div className={styles.report}>
            <span className={styles.donut} style={donutStyle()} />
            <ul className={styles.legend}>
              {DEMO_REPORT_SPLIT.map((slice) => (
                <li key={slice.label}>
                  <span className={styles.legendSwatch} />
                  {slice.label}
                  <strong>{slice.share}%</strong>
                </li>
              ))}
            </ul>
          </div>
        </BentoCard>
      </div>

      <Reveal className={styles.more}>
        <h3 className={styles.moreTitle}>Y además</h3>
        <ul className={styles.moreList}>
          {MORE_CAPABILITIES.map((capability) => (
            <li className={styles.moreItem} key={capability.title}>
              <LandingIcon className={styles.moreIcon} icon={capability.icon} size={18} />
              <span>
                <strong>{capability.title}</strong>
                <span className={styles.moreText}>{capability.description}</span>
              </span>
            </li>
          ))}
        </ul>
      </Reveal>
    </div>
  </section>
)
