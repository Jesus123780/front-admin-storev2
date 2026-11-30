import type { CSSProperties } from 'react'

import { DEMO_LABEL, DEMO_MOVEMENTS } from '../../constants/demo'
import shared from '../../shared.module.css'
import { LandingIcon } from '../LandingIcon'
import { Reveal } from '../Reveal'
import styles from './styles.module.css'

const CAPABILITIES = [
  'Ventas',
  'Movimientos de caja',
  'Aperturas y cierres',
  'Devoluciones',
  'Historial financiero',
  'Reportes'
] as const

const SUMMARY = [
  { label: 'Ingresos', value: '$3.920.000', tone: 'in' },
  { label: 'Egresos', value: '$1.140.500', tone: 'out' },
  { label: 'Devoluciones', value: '$64.000', tone: 'neutral' }
] as const

/** Ingresos y egresos relativos (0-100) por día de la semana. */
const WEEK = [
  { day: 'L', income: 52, expense: 22 },
  { day: 'M', income: 61, expense: 30 },
  { day: 'X', income: 48, expense: 18 },
  { day: 'J', income: 74, expense: 35 },
  { day: 'V', income: 92, expense: 28 },
  { day: 'S', income: 100, expense: 40 },
  { day: 'D', income: 66, expense: 20 }
] as const

export const FinancialOverview = () => (
  <section aria-labelledby='finance-title' className={`${shared.section} ${styles.section}`} id='finanzas'>
    <div className={shared.container}>
      <Reveal className={`${shared.sectionHeader} ${styles.header}`}>
        <p className={`${shared.eyebrow} ${styles.eyebrow}`}>Control financiero</p>
        <h2 className={shared.title} id='finance-title'>Tu dinero, claro y al día</h2>
        <p className={styles.lead}>
          Abre y cierra caja, registra entradas y salidas, gestiona devoluciones y consulta el
          historial completo sin hojas de cálculo.
        </p>
        <ul className={styles.chips}>
          {CAPABILITIES.map((capability) => <li key={capability}>{capability}</li>)}
        </ul>
      </Reveal>

      <div className={styles.grid}>
        <Reveal className={styles.panel}>
          <div aria-hidden='true'>
            <div className={styles.panelHead}>
              <span>Resumen semanal</span>
              <span className={styles.demo}>{DEMO_LABEL}</span>
            </div>
            <dl className={styles.summary}>
              {SUMMARY.map((item) => (
                <div data-tone={item.tone} key={item.label}>
                  <dt>{item.label}</dt>
                  <dd>{item.value}</dd>
                </div>
              ))}
            </dl>
            <div className={styles.chart}>
              {WEEK.map((entry, index) => (
                <div className={styles.day} key={entry.day} style={{ '--i': index } as CSSProperties}>
                  <span className={styles.bars}>
                    <span className={styles.income} style={{ '--h': entry.income / 100 } as CSSProperties} />
                    <span className={styles.expense} style={{ '--h': entry.expense / 100 } as CSSProperties} />
                  </span>
                  <span className={styles.dayLabel}>{entry.day}</span>
                </div>
              ))}
            </div>
            <div className={styles.legend}>
              <span><i className={styles.income} /> Ingresos</span>
              <span><i className={styles.expense} /> Egresos</span>
            </div>
          </div>
        </Reveal>

        <Reveal className={styles.side} delay={120}>
          <div aria-hidden='true' className={styles.closing}>
            <div className={styles.closingHead}>
              <LandingIcon icon='IconInvoice' size={18} />
              Cierre de caja
            </div>
            <div className={styles.closingRow}><span>Esperado</span><strong>$1.462.000</strong></div>
            <div className={styles.closingRow}><span>Contado</span><strong>$1.462.000</strong></div>
            <div className={styles.balanced}>
              <LandingIcon icon='IconMiniCheck' size={14} />
              Caja cuadrada · diferencia $0
            </div>
          </div>

          <ol aria-hidden='true' className={styles.timeline}>
            {DEMO_MOVEMENTS.map((movement, index) => (
              <li data-kind={movement.kind} key={movement.label} style={{ '--i': index } as CSSProperties}>
                <span className={styles.timelineDot} />
                <span className={styles.timelineCopy}>
                  <strong>{movement.label}</strong>
                  <span>{movement.detail}</span>
                </span>
                <span className={styles.timelineAmount}>
                  {movement.kind === 'in' ? '+' : '−'}{movement.amount}
                </span>
              </li>
            ))}
          </ol>
          <p className={shared.visuallyHidden}>
            Ilustración de un resumen financiero, un cierre de caja cuadrado y el historial de
            movimientos. {DEMO_LABEL}.
          </p>
        </Reveal>
      </div>
    </div>
  </section>
)
