'use client'

import {
 type Client,CLIENT_STATE, useColorByLetters 
} from 'npm-pkg-hook'
import {
  getGlobalStyle,
  Icon,
  Section,
  StatusTag,
  Table,
  TableCell,
  Text,
  useDateFormatter
} from 'pkg-components'
import { memo } from 'react'

import { isGenericClient } from '../../fiscal/partyForm'
import { clientFullName, clientInitials } from '../format'
import styles from '../styles.module.css'
import { ClientRowActions } from './ClientRowActions'
import { CopyValue } from './CopyValue'

export interface ClientsTablePermissions {
  canEdit: boolean
  canEditFiscal?: boolean
  canSetStatus: boolean
  canDelete: boolean
}

interface ClientsTableProps {
  clients: Client[]
  permissions: ClientsTablePermissions
  isPending: (cliId: string) => boolean
  onView: (client: Client) => void
  onEdit: (client: Client) => void
  onEditFiscal?: (client: Client) => void
  onToggleStatus: (client: Client) => void
  onDelete: (client: Client) => void
}

/** Columnas estables (fuera del componente para no recrearlas en cada render). */
const CLIENT_COLUMNS = [
  { id: 'client', name: 'Cliente', key: 'clientName', justify: 'flex-start' as const, width: '1.4fr', minWidth: 220, maxWidth: 420, resizable: true },
  { id: 'contact', name: 'Contacto', key: 'clientNumber', justify: 'flex-start' as const, width: '230px', minWidth: 210, maxWidth: 300, resizable: true },
  { id: 'status', name: 'Estado', key: 'clState', justify: 'flex-start' as const, width: '120px', minWidth: 110, maxWidth: 160 },
  { id: 'createAt', name: 'Registro', key: 'createAt', justify: 'flex-start' as const, width: '170px', minWidth: 160, maxWidth: 240, resizable: true },
  { id: 'note', name: 'Dirección o nota', key: 'ClientAddress', justify: 'flex-start' as const, width: '1fr', minWidth: 160, maxWidth: 360, resizable: true },
  { id: 'actions', name: 'Acciones', key: '', justify: 'flex-end' as const, width: '200px', minWidth: 190, maxWidth: 230 }
]

const Missing = () => <span className={styles.missing} aria-label='Sin dato'>—</span>

/**
 * Tabla de clientes sobre el componente `Table` de pkg-components (mismo patrón del resto del POS).
 * Ningún clic de fila navega; las acciones viven en la última columna.
 */
const ClientsTableComponent = ({ clients, permissions, isPending, onView, onEdit, onEditFiscal, onToggleStatus, onDelete }: ClientsTableProps) => {
  const { formatDate } = useDateFormatter()
  const { getCustomColors } = useColorByLetters()

  return (
    <div className={styles.tableWrap}>
      <Table
        columnStorageKey='clients-table-v6'
        data={clients}
        enableColumnResize
        pointer={false}
        renderBody={(rows, titles, indexFirstElem) => rows.map((client: Client, index: number) => {
          const id = String(client.cliId)
          const name = clientFullName(client.clientName, client.clientLastName)
          const isActive = Number(client.clState) > CLIENT_STATE.INACTIVE
          const pending = isPending(id)
          const rowIndex = indexFirstElem + index
          const colors = getCustomColors(name)

          return (
            <Section aria-busy={pending} columnWidth={titles} key={id} odd padding='8px 0px'>
              <TableCell col={0} row={rowIndex}>
                <div className={styles.clientCell}>
                  <span
                    aria-hidden='true'
                    className={styles.avatar}
                    style={{ backgroundColor: colors.bgColor, color: colors.color, borderColor: `${colors.borderColor}50` }}
                  >
                    {clientInitials(client.clientName, client.clientLastName)}
                  </span>
                  <div className={styles.clientText}>
                    <CopyValue label={`Copiar nombre de ${name}`} text={name}>
                      <Text as='span' customSize='0.875rem' weight={600}>{name}</Text>
                    </CopyValue>
                    {client.ccClient
                      ? (
                        <CopyValue label={`Copiar documento de ${name}`} text={client.ccClient}>
                          <span className={styles.document}>
                            <Icon color={getGlobalStyle('--color-neutral-gray-dark')} icon='IconFingerPrint' size={14} />
                            <span className={styles.documentText}>Doc. {client.ccClient}</span>
                          </span>
                        </CopyValue>
                      )
                      : (
                        <span className={styles.document}>
                          <Icon color={getGlobalStyle('--color-neutral-gray-dark')} icon='IconFingerPrint' size={14} />
                          <span className={styles.documentText}>Sin documento</span>
                        </span>
                      )}
                  </div>
                </div>
              </TableCell>
              <TableCell col={1} row={rowIndex}>
                {client.clientNumber
                  ? (
                    <CopyValue label={`Copiar teléfono de ${name}`} text={client.clientNumber}>
                      <span className={styles.contact} title={client.clientNumber}>
                        <Icon color={getGlobalStyle('--color-primary-red')} icon='IconPhone' size={16} />
                        <span className={styles.contactText}>{client.clientNumber}</span>
                      </span>
                    </CopyValue>
                  )
                  : <Missing />}
              </TableCell>
              <TableCell col={2} row={rowIndex}>
                <StatusTag
                  label={isActive ? 'Activo' : 'Inactivo'}
                  size='sm'
                  tone={isActive ? 'success' : 'pending'}
                />
              </TableCell>
              <TableCell col={3} row={rowIndex}>
                {client.createAt
                  ? (
                    <CopyValue label={`Copiar fecha de registro de ${name}`} text={formatDate(client.createAt)}>
                      <span className={styles.tabular}>{formatDate(client.createAt)}</span>
                    </CopyValue>
                  )
                  : <Missing />}
              </TableCell>
              <TableCell col={4} row={rowIndex}>
                {client.ClientAddress
                  ? (
                    <CopyValue label={`Copiar dirección o nota de ${name}`} text={client.ClientAddress}>
                      <span className={styles.truncate} title={client.ClientAddress}>{client.ClientAddress}</span>
                    </CopyValue>
                  )
                  : <Missing />}
              </TableCell>
              <TableCell col={5} row={rowIndex}>
                <ClientRowActions
                  busy={pending}
                  canDelete={permissions.canDelete}
                  canEdit={permissions.canEdit}
                  canEditFiscal={permissions.canEditFiscal && !isGenericClient(client)}
                  canSetStatus={permissions.canSetStatus}
                  clientName={name}
                  isActive={isActive}
                  onDelete={() => onDelete(client)}
                  onEdit={() => onEdit(client)}
                  onEditFiscal={onEditFiscal && (() => onEditFiscal(client))}
                  onToggleStatus={() => onToggleStatus(client)}
                  onView={() => onView(client)}
                />
              </TableCell>
            </Section>
          )
        })}
        titles={CLIENT_COLUMNS}
      />
    </div>
  )
}

export const ClientsTable = memo(ClientsTableComponent)
