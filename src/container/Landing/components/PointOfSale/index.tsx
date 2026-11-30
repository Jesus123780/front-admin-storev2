import type { CSSProperties } from 'react'

import {
  DEMO_CART,
  DEMO_CART_TOTAL,
  DEMO_LABEL,
  DEMO_PAYMENT_METHODS,
  DEMO_PRODUCTS
} from '../../constants/demo'
import shared from '../../shared.module.css'
import { LandingIcon } from '../LandingIcon'
import { Reveal } from '../Reveal'
import styles from './styles.module.css'

const POS_POINTS = [
  { icon: 'IconSearch', title: 'Encuentra cualquier producto', text: 'Busca por nombre o categoría, o escanea su código de barras o QR.' },
  { icon: 'IconShopping', title: 'Arma el carrito sin fricción', text: 'Ajusta cantidades y revisa el resumen antes de cobrar.' },
  { icon: 'IconDollar', title: 'Cobra como prefiera tu cliente', text: 'Efectivo, tarjeta o transferencia, asociados a la caja abierta.' }
] as const

export const PointOfSale = () => (
  <section aria-labelledby='pos-title' className={`${shared.section} ${shared.sectionSubtle}`} id='punto-de-venta'>
    <div className={`${shared.container} ${styles.layout}`}>
      <Reveal className={styles.copy}>
        <p className={shared.eyebrow}>Punto de venta</p>
        <h2 className={shared.title} id='pos-title'>Vender rápido también es vender mejor</h2>
        <p className={shared.lead}>
          Un POS pensado para la fila de la hora pico: pocos toques, información clara y cada
          venta registrada en el inventario y la caja al instante.
        </p>
        <ul className={styles.points}>
          {POS_POINTS.map((point) => (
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

      <Reveal className={styles.demoWrap} delay={120}>
        <figure className={styles.demo}>
          <figcaption className={shared.visuallyHidden}>
            Ilustración del punto de venta: catálogo, carrito, métodos de pago y total. {DEMO_LABEL}.
          </figcaption>
          <div aria-hidden='true' className={styles.terminal}>
            <div className={styles.catalog}>
              <div className={styles.search}>
                <LandingIcon icon='IconSearch' size={14} />
                <span>Buscar o escanear…</span>
                <span className={styles.scanBadge}><LandingIcon icon='IconBarcode' size={14} /></span>
              </div>
              <div className={styles.products}>
                {DEMO_PRODUCTS.map((product, index) => (
                  <span
                    className={styles.product}
                    data-picked={index < 3}
                    key={product.name}
                    style={{ '--i': index } as CSSProperties}
                  >
                    <span className={styles.productIcon}><LandingIcon icon={product.icon} size={20} /></span>
                    <span className={styles.productName}>{product.name}</span>
                    <span className={styles.productPrice}>{product.price}</span>
                  </span>
                ))}
              </div>
            </div>

            <div className={styles.cart}>
              <div className={styles.cartHead}>
                <span>Carrito</span>
                <span className={shared.demoTag}>{DEMO_LABEL}</span>
              </div>
              <ul className={styles.lines}>
                {DEMO_CART.map((line, index) => (
                  <li key={line.name} style={{ '--i': index } as CSSProperties}>
                    <span className={styles.qty}>{line.quantity}</span>
                    <span className={styles.lineName}>{line.name}</span>
                    <span>{line.amount}</span>
                  </li>
                ))}
              </ul>
              <div className={styles.methods}>
                {DEMO_PAYMENT_METHODS.map((method, index) => (
                  <span className={index === 1 ? styles.methodActive : styles.method} key={method}>{method}</span>
                ))}
              </div>
              <div className={styles.summary}>
                <span>Total a cobrar</span>
                <strong>{DEMO_CART_TOTAL}</strong>
              </div>
              <span className={styles.charge}>
                Cobrar {DEMO_CART_TOTAL}
              </span>
            </div>
          </div>
        </figure>
      </Reveal>
    </div>
  </section>
)
