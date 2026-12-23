'use client'

import { useId } from 'react'

import styles from './styles.module.css'

interface SparklineProps {
  data?: readonly (number | null)[]
  stroke?: string
  fill?: string
  width?: number
  height?: number
  ariaLabel?: string
}

type Point = [number, number]

const fmt = (value: number) => value.toFixed(2)

/**
 * Curva cúbica monótona (Fritsch–Carlson): suave, sin picos y sin sobrepasar los datos
 * (no inventa valores por encima del máximo ni por debajo del mínimo de cada tramo).
 */
const smoothPath = (points: Point[]): string => {
  const n = points.length
  if (n < 3) return points.map(([x, y], index) => `${index ? 'L' : 'M'}${fmt(x)},${fmt(y)}`).join(' ')
  const dx: number[] = [], slope: number[] = []
  for (let i = 0; i < n - 1; i++) {
    dx[i] = points[i + 1][0] - points[i][0]
    slope[i] = dx[i] ? (points[i + 1][1] - points[i][1]) / dx[i] : 0
  }
  const tangent: number[] = [slope[0]]
  for (let i = 1; i < n - 1; i++) {
    tangent[i] = slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2
  }
  tangent[n - 1] = slope[n - 2]
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) { tangent[i] = 0; tangent[i + 1] = 0; continue }
    const a = tangent[i] / slope[i], b = tangent[i + 1] / slope[i]
    const h = a * a + b * b
    if (h > 9) {
      const t = 3 / Math.sqrt(h)
      tangent[i] = t * a * slope[i]
      tangent[i + 1] = t * b * slope[i]
    }
  }
  let d = `M${fmt(points[0][0])},${fmt(points[0][1])}`
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = points[i], [x1, y1] = points[i + 1]
    const c = dx[i] / 3
    d += ` C${fmt(x0 + c)},${fmt(y0 + tangent[i] * c)} ${fmt(x1 - c)},${fmt(y1 - tangent[i + 1] * c)} ${fmt(x1)},${fmt(y1)}`
  }
  return d
}

export const Sparkline = ({ data = [], stroke = 'var(--color-feedback-success-dark)', fill = 'transparent', width = 96, height = 32, ariaLabel = 'Tendencia' }: SparklineProps) => {
  const id = `spark-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const values = Array.isArray(data) ? data.map(value => typeof value === 'number' && Number.isFinite(value) ? value : null) : []
  const known = values.filter((value): value is number => value !== null)
  if (known.length < 2 || width <= 6 || height <= 6) return null

  const min = Math.min(...known), max = Math.max(...known)
  const range = max - min
  const groups: Point[][] = []
  let group: Point[] = []
  values.forEach((value, index) => {
    if (value === null) {
      if (group.length) groups.push(group)
      group = []
      return
    }
    group.push([3 + index * (width - 6) / (values.length - 1), range ? height - 3 - (value - min) / range * (height - 6) : height / 2])
  })
  if (group.length) groups.push(group)

  const line = smoothPath
  const showArea = fill !== 'transparent' && (min !== 0 || max !== 0)

  return (
    <svg aria-label={ariaLabel} className={styles.svg} height={height} preserveAspectRatio='none' role='img' viewBox={`0 0 ${width} ${height}`} width={width}>
      <defs>
        <linearGradient id={id} x1='0' x2='0' y1='0' y2='1'>
          <stop offset='0%' stopColor={fill} stopOpacity='.16' />
          <stop offset='100%' stopColor={fill} stopOpacity='0' />
        </linearGradient>
      </defs>
      {groups.map((points, index) => points.length === 1
        ? <circle cx={points[0][0]} cy={points[0][1]} fill={stroke} key={index} r='2' />
        : (
          <g key={index}>
            {showArea && <path d={`${line(points)} L${points[points.length - 1][0]},${height} L${points[0][0]},${height} Z`} fill={`url(#${id})`} />}
            <path d={line(points)} fill='none' stroke={stroke} strokeLinecap='round' strokeLinejoin='round' strokeWidth='2' vectorEffect='non-scaling-stroke' />
          </g>
          ))}
    </svg>
  )
}
