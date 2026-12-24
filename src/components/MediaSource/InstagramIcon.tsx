import React from 'react'

/** Identifies the integration; the brand colors are not used anywhere else. */
export const InstagramIcon: React.FC<{ size?: number }> = ({ size = 20 }) => {
  const id = React.useId()
  return (
    <svg aria-hidden='true' focusable='false' height={size} viewBox='0 0 24 24' width={size}>
      <defs>
        <linearGradient id={id} x1='0' x2='1' y1='1' y2='0'>
          <stop offset='0' stopColor='#feda75' /><stop offset='.3' stopColor='#fa7e1e' /><stop offset='.55' stopColor='#d62976' />
          <stop offset='.8' stopColor='#962fbf' /><stop offset='1' stopColor='#4f5bd5' />
        </linearGradient>
      </defs>
      <g fill='none' stroke={`url(#${id})`} strokeWidth='2'>
        <rect height='18' rx='5.5' width='18' x='3' y='3' /><circle cx='12' cy='12' r='4.2' />
      </g>
      <circle cx='17.2' cy='6.8' fill={`url(#${id})`} r='1.3' />
    </svg>
  )
}
