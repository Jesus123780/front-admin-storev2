'use client'

import type { UnprofitableProducts } from 'npm-pkg-hook'
import {
  AwesomeModal, Button, ContextualEmptyState, Section, StatusTag, Table, TableCell, Text
} from 'pkg-components'
import React, { type ComponentProps } from 'react'

import { PROFIT_VERDICT } from '@/components/ProfitVerdict/verdict'
import { UnitCardsProvider, UnitIdentity } from '@/components/UnitIdentity'

import { moneyOrDash, percentOrDash } from '../profitability/format'
import { unknownReason } from './ProductListKpis'
import styles from './styles.module.css'

type Item = UnprofitableProducts['items'][number]

const TITLES: ComponentProps<typeof Table>['titles'] = [
  { id: 'name', name: 'Producto', width: '2fr', justify: 'flex-start', sortable: false, draggable: false },
  { id: 'verdict', name: 'Veredicto', width: '1fr', justify: 'flex-start', sortable: false, draggable: false },
  { id: 'profit', name: 'Utilidad bruta', width: '1fr', justify: 'flex-end', sortable: false, draggable: false },
  { id: 'margin', name: 'Margen', width: '1fr', justify: 'flex-end', sortable: false, draggable: false }
]

interface UnprofitableProductsDialogProps {
  show: boolean
  data: UnprofitableProducts | null
  onClose: () => void
  /** Abre el producto (su pestaña de rentabilidad muestra el diagnóstico). */
  onOpenProduct: (pId: string) => void
}

/**
 * Productos no rentables según las ventas de los últimos 30 días (mismo cálculo de la tabla de rentabilidad),
 * de mayor a menor pérdida.
 * @param root0 - Props.
 * @param root0.show - Visible.
 * @param root0.data - Resultado del servidor.
 * @param root0.onClose - Cerrar.
 * @param root0.onOpenProduct - Abrir un producto.
 * @returns Diálogo.
 */
export const UnprofitableProductsDialog: React.FC<UnprofitableProductsDialogProps> = ({ show, data, onClose, onOpenProduct }) => {
  const items = data?.items ?? []
  const hidden = data ? data.total - items.length : 0
  const renderBody: ComponentProps<typeof Table>['renderBody'] = (rows, _titles, firstIndex) => rows.map((item: Item, index: number) => {
    const row = firstIndex + index
    const verdict = PROFIT_VERDICT[item.verdict]

    return (
      <Section columnWidth={TITLES} key={item.id}>
        <TableCell col={0} row={row}>
          <UnitIdentity name={item.name ?? 'Sin nombre'} showSku unitId={item.id}>
            <Button aria-label={`Abrir ${item.name ?? 'producto'}`} type='button' onClick={() => onOpenProduct(item.id)}>{item.name ?? 'Sin nombre'}</Button>
          </UnitIdentity>
        </TableCell>
        <TableCell col={1} row={row}><StatusTag label={verdict.label} size='sm' tone={verdict.tone} /></TableCell>
        <TableCell col={2} row={row}>{moneyOrDash(item.profit)}</TableCell>
        <TableCell col={3} row={row}>{percentOrDash(item.marginPct)}</TableCell>
      </Section>
    )
  })

  return (
    <AwesomeModal footer={false} header padding='var(--spacing-2xl)' show={show} size='medium' title='Productos no rentables (últimos 30 días)' onCancel={onClose} onHide={onClose}>
      <div className={styles.unprofitable}>
        <Text as='p' color='gray-dark' size='sm'>
          Según las ventas de los últimos 30 días: pérdida, sin ganancia o margen bajo el objetivo. No evalúa el precio contra el costo actual; eso está en la pestaña Rentabilidad de cada producto.
        </Text>
        {items.length > 0
          ? (
            <UnitCardsProvider units={items.map(item => ({ unitId: item.id }))}>
              <Table
                autoDetectColumnTypes={false}
                checkbox={false}
                data={items}
                enableColumnDrag={false}
                enableColumnFormatting={false}
                enableColumnResize={false}
                pointer={false}
                renderBody={renderBody}
                reorderBodyChildren={false}
                titles={TITLES}
              />
            </UnitCardsProvider>
            )
          : <ContextualEmptyState appearance='plain' description={data && data.unknown > 0 ? unknownReason(data) : 'Ningún producto con ventas en los últimos 30 días tiene pérdida ni margen bajo.'} icon='IconSales' layout='stacked' title='Sin productos no rentables' />}
        {hidden > 0 && <Text as='p' color='gray-dark' size='xs'>{`Y ${hidden} más. Revísalos en la tabla de rentabilidad del inventario.`}</Text>}
        {data && data.unknown > 0 && items.length > 0 && <Text as='p' color='gray-dark' size='xs'>{unknownReason(data)}</Text>}
      </div>
    </AwesomeModal>
  )
}
