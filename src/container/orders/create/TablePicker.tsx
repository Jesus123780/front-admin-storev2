'use client'

import { useTableFloor } from 'npm-pkg-hook'
import {
  AwesomeModal,
  type FloorTableView,
  TableFloor
} from 'pkg-components'
import { MODAL_SIZES } from 'pkg-components/stories/organisms/AwesomeModal/constanst'

import { useModalLayer } from './modalLayers'
import {
 resolveTableTarget, type TableTarget, type TargetFloorTable 
} from './tableTarget'

interface TablePickerProps {
  show: boolean
  /** Table the POS is currently sending to (highlighted). */
  selectedTableId?: string | null
  onHide: () => void
  /** The picked table resolved to where its orders go, or why it cannot take them. */
  onPick: (target: TableTarget) => void
}

/** "Enviar a mesa": the floor (same component as /tables) to pick the table the POS sends orders to. */
export const TablePicker = ({ show, selectedTableId = null, onHide, onPick }: TablePickerProps) => {
  // Fetched only while open; cache-and-network refreshes the floor every time it opens.
  const { tables, loading, error, refetch } = useTableFloor({ skip: !show })
  const zIndex = useModalLayer(show)

  return (
    <AwesomeModal
      footer={false}
      header
      onCancel={onHide}
      onHide={onHide}
      padding={0}
      show={show}
      size={MODAL_SIZES.large}
      title='Enviar a una mesa'
      zIndex={zIndex}
    >
      {show && (
        <TableFloor
          tables={tables as FloorTableView[]}
          loading={loading}
          error={error !== null && error !== undefined ? 'No fue posible cargar el salón.' : null}
          onRetry={() => { void refetch() }}
          selectedTableId={selectedTableId}
          onSelect={table => { onPick(resolveTableTarget(table as unknown as TargetFloorTable)) }}
        />
      )}
    </AwesomeModal>
  )
}
