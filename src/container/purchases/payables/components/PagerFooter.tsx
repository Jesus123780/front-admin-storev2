'use client'

import { Pagination } from 'pkg-components'
import { useMemo } from 'react'

import styles from '../payables.module.css'

interface PagerFooterProps {
  page: number
  pageSize: number
  total: number
  shown: number
  noun: string
  loading: boolean
  onPage: (page: number) => void
}

/** Pie de tabla con rango visible y paginación de servidor (mismo patrón que Proveedores). */
export const PagerFooter = ({ page, pageSize, total, shown, noun, loading, onPage }: PagerFooterProps) => {
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const items = useMemo(() => Array.from({ length: totalPages }, (_, index) => index + 1), [totalPages])
  if (total === 0) {return null}
  const from = shown > 0 ? (page - 1) * pageSize + 1 : 0
  return (
    <footer className={styles.footer}>
      <span className={styles.footerText}>Mostrando {from}–{from > 0 ? from + shown - 1 : 0} de {total} {noun}</span>
      {totalPages > 1 && (
        <Pagination
          currentPage={Math.min(page, totalPages)}
          handleNextPage={() => { if (!loading && page < totalPages) {onPage(page + 1)} }}
          handleOnClick={(value: number) => { if (!loading) {onPage(value)} }}
          handlePrevPage={() => { if (!loading && page > 1) {onPage(page - 1)} }}
          isVisableButtonLeft={page > 1}
          isVisableButtonRight={page < totalPages}
          isVisableButtons
          items={items}
          loading={loading}
          size='sm'
        />
      )}
    </footer>
  )
}
