'use client'

import {
  type DashboardFilterInput,
  type DashboardProfitabilityDimension,
  type DashboardProfitabilityOrder,
  type DashboardProfitabilityRow,
  isCoveragePartial,
  useDashboardProfitability
} from 'npm-pkg-hook'
import {
  ContextualEmptyState,
  getGlobalStyle,
  Icon,
  NewSelect,
  NumberFormat,
  Pagination,
  Section,
  SegmentedControl,
  Skeleton,
  StatusTag,
  Table,
  TableCell,
  Text,
  Tooltip
} from 'pkg-components'
import {
  type ComponentProps, type ReactNode, useEffect, useId, useMemo, useState
} from 'react'

import { isUnprofitable, PROFIT_VERDICT } from '@/components/ProfitVerdict/verdict'
import { UnitCardsProvider, UnitIdentity } from '@/components/UnitIdentity'

import { buildPaginationItems } from '../../../../management/helpers'
import { formatCount, formatNumber } from '../../utils/format'
import { FINANCIAL_PAGE_SIZE } from './financialConfig'
import styles from './profitability.module.css'
import { ProfitabilityEmptyIllustration, ProfitabilityErrorIllustration } from './ProfitabilityIllustrations'
import {
  PROFITABILITY_DIMENSIONS,
  PROFITABILITY_HINTS,
  PROFITABILITY_ORDERS,
  type ProfitabilityColumn,
  profitabilityColumns
} from './profitabilityConfig'
import { percentBarWidth, profitTone } from './profitabilityFormat'

interface ProfitabilityTableProps {
  filter: DashboardFilterInput | undefined
  currency: string
}

type TableTitles = ComponentProps<typeof Table>['titles']
interface SkeletonRow { skeleton: true, key: string }

const SKELETON_ROWS: SkeletonRow[] = Array.from({ length: 6 }, (_, index) => ({ skeleton: true, key: `skeleton-${index}` }))

const isSkeleton = (item: unknown): item is SkeletonRow =>
  typeof item === 'object' && item !== null && 'skeleton' in item

/** Cabecera con ayuda: el título abreviado se explica en un tooltip alcanzable con teclado. */
const headerHint = (column: ProfitabilityColumn) => {
  if (!column.hint) {return undefined}
  const hint = column.hint
  const HeaderHint = () => (
    <Tooltip portal position='top' text={hint}>
      <span aria-label={hint} className={styles.hint} role='img' tabIndex={0}>
        <Icon color={getGlobalStyle('--color-neutral-gray-dark')} icon='IconInfo' size={12} />
      </span>
    </Tooltip>
  )
  HeaderHint.displayName = `HeaderHint(${column.id})`
  return HeaderHint
}

const toTitles = (columns: ProfitabilityColumn[]): TableTitles => columns.map((column) => ({
  id: column.id,
  name: column.label,
  width: column.width,
  minWidth: column.minWidth,
  justify: column.numeric ? 'flex-end' : 'flex-start',
  sortable: false,
  draggable: false,
  resizable: false,
  render: headerHint(column)
}))

/** Dato no calculable: guion atenuado con su motivo para lectores de pantalla (nunca 0). */
const missing = (reason: string) => (
  <span aria-label={reason} className={styles.missing} role='img' title={reason}>—</span>
)

const money = (value: number | null, currency: string, missingReason: string) => (
  value === null
    ? missing(missingReason)
    : <NumberFormat currency={currency} hideZeroCents={false} value={value.toFixed(2)} />
)

/** Porcentaje con barra compacta opcional (ancho = |valor| limitado a 100). */
const percent = (value: number | null, missingReason: string, withBar: boolean) => {
  if (value === null) {return missing(missingReason)}
  const tone = profitTone(value)
  return (
    <span className={styles.percent}>
      <span className={styles.figure} data-tone={tone}>{`${formatNumber(value)} %`}</span>
      {withBar && (
        <span aria-hidden='true' className={styles.bar}>
          <span className={styles.barFill} data-tone={tone} style={{ transform: `scaleX(${percentBarWidth(value) / 100})` }} />
        </span>
      )}
    </span>
  )
}

/** Flecha decorativa del sentido de la utilidad (el signo y el color ya lo dicen). */
const trendIcon = (value: number | null) => {
  const tone = value === null ? null : profitTone(value)
  if (tone !== 'gain' && tone !== 'loss') {return null}
  return (
    <span aria-hidden='true' className={styles.trend} data-tone={tone}>
      <Icon color='currentColor' icon={tone === 'gain' ? 'IconArrowTop' : 'IconArrowBottom'} size={10} />
    </span>
  )
}

const unknownCostHint = (units: number) =>
  `${formatCount(units)} ${units === 1 ? 'unidad vendida' : 'unidades vendidas'} sin costo registrado: costo, utilidad, margen y markup no se calculan.`

const statusTags = (item: DashboardProfitabilityRow): ReactNode => {
  // Veredicto del motor único del servidor (el mismo del diagnóstico del producto).
  const verdict = isUnprofitable(item.verdict) ? PROFIT_VERDICT[item.verdict] : null
  if (!verdict && item.unknownCostUnits <= 0) {return null}
  return (
    <span className={styles.tags}>
      {verdict && (
        <Tooltip portal position='top' text={verdict.hint}>
          <span><StatusTag label={verdict.label} size='sm' tone={verdict.tone} /></span>
        </Tooltip>
      )}
      {item.unknownCostUnits > 0 && (
        <Tooltip portal position='top' text={unknownCostHint(item.unknownCostUnits)}>
          <span><StatusTag label='Sin costo' size='sm' tone='review' /></span>
        </Tooltip>
      )}
    </span>
  )
}

/**
 * Rentabilidad por producto o categoría del periodo.
 * Costos que el servidor no conoce se muestran como no calculables (nunca 0) y se marcan «Sin costo»;
 * filas que venden bajo su costo se marcan «Bajo costo». Las cifras llegan calculadas del servidor.
 *
 * @param props - Filtro del periodo y moneda.
 * @returns Encabezado con controles, tabla, avisos y paginación.
 */
export const ProfitabilityTable = ({ filter, currency }: ProfitabilityTableProps) => {
  const [dimension, setDimension] = useState<DashboardProfitabilityDimension>('PRODUCT')
  const [order, setOrder] = useState<DashboardProfitabilityOrder>('PROFIT_DESC')
  const [page, setPage] = useState(0)
  const titleId = useId()

  const [data, {
    loading, error, refetch, refreshing
  }] = useDashboardProfitability(filter ?? {}, {
    dimension,
    order,
    limit: FINANCIAL_PAGE_SIZE,
    offset: page * FINANCIAL_PAGE_SIZE,
    skip: !filter
  })

  // Un periodo nuevo vuelve a la primera página.
  const filterKey = JSON.stringify(filter ?? null)
  useEffect(() => { setPage(0) }, [filterKey])

  const rows = data?.rows ?? []
  const total = data?.total ?? 0
  const totalPages = Math.max(1, Math.ceil(total / FINANCIAL_PAGE_SIZE))
  const currentPage = Math.min(page, totalPages - 1)
  const initialLoading = loading && !data
  const dimensionWord = dimension === 'PRODUCT' ? 'producto' : 'categoría'
  const dimensionMeta = PROFITABILITY_DIMENSIONS.find((item) => item.value === dimension) ?? PROFITABILITY_DIMENSIONS[0]
  const nameLabel = dimensionMeta.column
  const dimensionIcon = dimensionMeta.icon

  // La última fila de la última página puede desaparecer: vuelve a la última página existente.
  useEffect(() => {
    if (!loading && !error && page > totalPages - 1) {setPage(totalPages - 1)}
  }, [loading, error, page, totalPages])

  const columns = useMemo(() => profitabilityColumns(nameLabel), [nameLabel])
  const titles = useMemo(() => toTitles(columns), [columns])
  const pageItems = useMemo(() => buildPaginationItems(totalPages), [totalPages])

  const changeDimension = (value: DashboardProfitabilityDimension) => { setDimension(value); setPage(0) }
  const changeOrder = (value: unknown) => { setOrder(String(value) as DashboardProfitabilityOrder); setPage(0) }

  const renderRows: ComponentProps<typeof Table>['renderBody'] = (items, _titles, firstIndex) =>
    items.map((item: DashboardProfitabilityRow | SkeletonRow, index: number) => {
      const row = firstIndex + index
      if (isSkeleton(item)) {
        return (
          <Section aria-hidden='true' className={styles.row} columnWidth={titles} key={item.key}>
            {columns.map((column) => (
              <div className={column.numeric ? styles.cellNumeric : styles.cellText} key={column.id}>
                <Skeleton borderRadius='4px' height={12} width={column.numeric ? '60%' : '75%'} />
              </div>
            ))}
          </Section>
        )
      }
      const reason = item.unknownCostUnits > 0 ? PROFITABILITY_HINTS.notComputable : 'Sin datos'
      const name = item.name ?? 'Sin nombre'
      const label = (
        <span className={styles.nameBody}>
          <span className={styles.name} title={name}>{name}</span>
          {statusTags(item)}
        </span>
      )
      return (
        <Section className={styles.row} columnWidth={titles} key={`${item.id ?? name}-${row}`}>
          <TableCell className={styles.cellText} col={0} row={row}>
            {/* El resultado de la fila ya se lee en «Utilidad bruta» (signo, color y flecha): la miniatura no lo repite. */}
            {item.dimension === 'PRODUCT'
              ? <UnitIdentity name={name} showSku unitId={item.id}>{label}</UnitIdentity>
              : (
                <span className={styles.nameCell}>
                  <span aria-hidden='true' className={styles.avatar} data-tone={item.profit === null ? 'unknown' : profitTone(item.profit)}>
                    <Icon color='currentColor' icon={dimensionIcon} size={16} />
                  </span>
                  {label}
                </span>
              )}
          </TableCell>
          <TableCell className={styles.cellNumeric} col={1} row={row}>{formatCount(item.units)}</TableCell>
          <TableCell className={styles.cellNumeric} col={2} row={row}>{money(item.revenueExTax, currency, 'Sin datos')}</TableCell>
          <TableCell className={styles.cellNumeric} col={3} row={row}>{money(item.cost, currency, reason)}</TableCell>
          <TableCell className={`${styles.cellNumeric} ${styles.profit}`} col={4} row={row}>
            <span className={styles.profitValue}>
              {trendIcon(item.profit)}
              <span className={styles.figure} data-tone={profitTone(item.profit)}>{money(item.profit, currency, reason)}</span>
            </span>
          </TableCell>
          <TableCell className={styles.cellNumeric} col={5} row={row}>{percent(item.marginPct, reason, true)}</TableCell>
          <TableCell className={styles.cellNumeric} col={6} row={row}>{percent(item.markupPct, reason, false)}</TableCell>
          <TableCell className={styles.cellNumeric} col={7} row={row}>{percent(item.profitSharePct, reason, true)}</TableCell>
        </Section>
      )
    })

  const partial = data ? isCoveragePartial(data.coverage) : false
  const notes = data?.notes ?? []

  const body = (() => {
    if (error && !data) {
      return (
        <ContextualEmptyState
          actions={[{ id: 'retry', label: 'Reintentar', icon: 'IconReload', onClick: () => { void refetch() } }]}
          className={styles.state}
          description='Revisa la conexión con el servidor e intenta de nuevo.'
          icon={<ProfitabilityErrorIllustration />}
          iconSize='illustration'
          title='No se pudo cargar la rentabilidad.'
          tone='error'
        />
      )
    }
    if (!initialLoading && rows.length === 0) {
      return (
        <ContextualEmptyState
          className={styles.state}
          description={`Cambia el periodo o registra ventas para ver la utilidad por ${dimensionWord}.`}
          icon={<ProfitabilityEmptyIllustration />}
          iconSize='illustration'
          title='No hay ventas con rentabilidad calculable en este periodo.'
        />
      )
    }
    return (
      <div className={styles.tableFrame} data-refreshing={refreshing || undefined}>
        <UnitCardsProvider units={rows.flatMap(item => (item.dimension === 'PRODUCT' ? [{ unitId: item.id }] : []))}>
          <Table
            autoDetectColumnTypes={false}
            checkbox={false}
            data={initialLoading ? SKELETON_ROWS : rows}
            enableColumnDrag={false}
            enableColumnFormatting={false}
            enableColumnResize={false}
            loading={loading}
            pointer={false}
            renderBody={renderRows}
            reorderBodyChildren={false}
            stickyFirstColumn
            titles={titles}
          />
        </UnitCardsProvider>
      </div>
    )
  })()

  return (
    <section aria-labelledby={titleId} className={styles.root}>
      <header className={styles.header}>
        <div className={styles.headingRow}>
          <span aria-hidden='true' className={styles.badge}>
            <Icon color='currentColor' icon='IconChart' size={20} />
          </span>
          <div className={styles.heading}>
            <h3 className={styles.title} id={titleId}>Rentabilidad por {dimensionWord}</h3>
            <p className={styles.subtitle}>Utilidad bruta, margen y markup del periodo, sobre ingresos sin impuestos.</p>
          </div>
        </div>
        <div className={styles.controls}>
          <SegmentedControl
            ariaLabel='Agrupar por'
            className={styles.segmented}
            onChange={changeDimension}
            options={PROFITABILITY_DIMENSIONS}
            value={dimension}
          />
          <div className={styles.order}>
            <NewSelect
              getOptionLabel={(option: { label: string }) => option.label}
              getOptionValue={(option: { value: string }) => option.value}
              onValueChange={changeOrder}
              options={[...PROFITABILITY_ORDERS]}
              title='Ordenar por'
              value={order}
            />
          </div>
        </div>
      </header>

      {partial && (
        <p className={styles.notice} role='status'>
          <span aria-hidden='true' className={styles.noticeIcon}>
            <Icon color={getGlobalStyle('--color-feedback-warning-dark')} icon='IconChartAlert' size={16} />
          </span>
          <span>
            Costo incompleto: {formatCount(data?.coverage?.unknownCostUnits ?? 0)} unidades vendidas sin costo registrado.
            En esas filas costo, utilidad, margen y markup aparecen como «—» (no se completan con ceros).
          </span>
        </p>
      )}

      {body}

      {(total > 0 || notes.length > 0) && (
        <footer className={styles.footer}>
          {total > 0 && (
            <div className={styles.pager}>
              <Text aria-live='polite' className={styles.pageInfo} role='status'>
                Página {currentPage + 1} de {totalPages} · {formatCount(total)} {total === 1 ? 'fila' : 'filas'}{refreshing ? ' · actualizando' : ''}
              </Text>
              {totalPages > 1 && (
                <Pagination
                  currentPage={currentPage + 1}
                  handleNextPage={() => setPage((current) => Math.min(totalPages - 1, current + 1))}
                  handleOnClick={(pageNumber: number) => setPage(pageNumber - 1)}
                  handlePrevPage={() => setPage((current) => Math.max(0, current - 1))}
                  isVisableButtonLeft={currentPage > 0}
                  isVisableButtonRight={currentPage < totalPages - 1}
                  isVisableButtons
                  items={pageItems}
                  loading={false}
                  size='sm'
                />
              )}
            </div>
          )}
          {notes.length > 0 && (
            <details className={styles.method}>
              <summary>
                <span aria-hidden='true' className={styles.methodIcon}>
                  <Icon color='currentColor' icon='IconQuestion' size={14} />
                </span>
                <span>Cómo se calcula</span>
                <span aria-hidden='true' className={styles.chevron}>
                  <Icon color='currentColor' icon='IconArrowBottom' size={10} />
                </span>
              </summary>
              <ul>
                {notes.map((note) => (
                  <li key={note}>
                    <span aria-hidden='true' className={styles.noteIcon}>
                      <Icon color='currentColor' icon='IconInfo' size={12} />
                    </span>
                    <span>{note}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </footer>
      )}
    </section>
  )
}
