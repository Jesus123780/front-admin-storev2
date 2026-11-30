import { memo } from 'react'

import { clampSeats, tableShape } from '../helpers/table-catalog.utils'
import styles from './style.module.css'

interface TablePreviewProps {
  seats: number
  /** Short text inside the table (e.g. the number of the table). */
  label?: string
  muted?: boolean
  size?: number
}

/**
 * Top view of a table and its chairs (SVG, 1–30 seats, chairs never overlap).
 * @param root0 - Props.
 * @param root0.seats - Seats.
 * @param root0.label - Text in the middle.
 * @param root0.muted - Inactive table (grey).
 * @param root0.size - Rendered size in px.
 * @returns Preview.
 */
export const TablePreview = memo(({ seats, label, muted = false, size = 160 }: TablePreviewProps) => {
  const count = clampSeats(seats)
  const shape = tableShape(count)
  const pitch = shape.kind === 'rect' ? (shape.width - 8) / Math.max(1, Math.ceil((count - (count >= 10 ? 2 : 1)) / 2)) : 30
  const chair = Math.max(8, Math.min(24, pitch - 3))

  return (
    <svg
      aria-label={`Mesa de ${count} ${count === 1 ? 'asiento' : 'asientos'}`}
      className={`${styles.preview} ${muted ? styles.muted : ''}`}
      height={size}
      role='img'
      viewBox='0 0 200 200'
      width={size}
    >
      {shape.seats.map((seat, index) => (
        <rect
          className={styles.chair}
          height={chair * 0.8}
          key={index}
          rx={chair * 0.25}
          transform={`rotate(${seat.rotation} ${seat.x} ${seat.y})`}
          width={chair}
          x={seat.x - chair / 2}
          y={seat.y - (chair * 0.8) / 2}
        />
      ))}
      {shape.kind === 'round'
        ? <circle className={styles.table} cx={100} cy={100} r={shape.width / 2} />
        : <rect className={styles.table} height={shape.height} rx={12} width={shape.width} x={100 - shape.width / 2} y={100 - shape.height / 2} />}
      {label !== undefined && label !== '' && (
        <text className={styles.label} dominantBaseline='central' textAnchor='middle' x={100} y={100}>{label}</text>
      )}
    </svg>
  )
})
TablePreview.displayName = 'TablePreview'
