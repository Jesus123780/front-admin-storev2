'use client';

import { useRouter } from 'next/navigation';
import {
  type ThirdParty,
  type ThirdPartyStatus,
  useThirdParties,
  useThirdPartyMutations,
  useUser,
} from 'npm-pkg-hook';
import {
  Button,
  CopyToClipboard,
  Icon,
  InputQuery,
  Pagination,
  StatusTag,
  Table,
  TableCell,
  Text,
} from 'pkg-components';
import {
  type ComponentProps,
  type JSX,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import { useAccess } from '../../context/AccessContext';
import { Context } from '../../context/Context';
import { type SavedBurst,SupplierSavedBurst } from './components/SupplierSavedBurst';
import {
 type SupplierFormValues, toFlags, toInput
} from './form';
import styles from './styles.module.css';
import {
 SupplierDialog, type SupplierDialogState, type SupplierSaveOutcome 
} from './SupplierDialog';
import { SupplierProductsDialog } from './SupplierProductsDialog';
import { fieldOfServerError } from './validation';

const PAGE_SIZE = 50;

const CopyableValue = ({ value, label, icon, children }: { value: string, label: string, icon?: string, children: ReactNode }): JSX.Element => (
  <div className={styles.copyableValue}>
    {icon && <Icon color='var(--color-icons-gray, #717171)' icon={icon} size={14} />}
    {children}
    <div className={styles.copyValueAction}>
      <CopyToClipboard compact copiedMessage='Copiado' label={`Copiar ${label}`} showText={false} text={value} />
    </div>
  </div>
)

const TABLE_COLUMNS: ComponentProps<typeof Table>['titles'] = [
  {
    id: 'supplier',
    name: 'Proveedor',
    key: 'name',
    width: '1.5fr',
    minWidth: 180,
    dataType: 'text',
  },
  {
    id: 'document',
    name: 'Documento',
    key: 'docNumber',
    width: '1fr',
    minWidth: 150,
    dataType: 'text',
  },
  {
    id: 'contact',
    name: 'Contacto',
    key: 'contactName',
    width: '1.5fr',
    minWidth: 200,
    dataType: 'text',
  },
  {
    id: 'payment-term',
    name: 'Plazo de pago',
    key: 'paymentTermDays',
    width: '130px',
    minWidth: 120,
    dataType: 'number',
  },
  {
    id: 'tax-profile',
    name: 'Perfil tributario',
    width: '1.5fr',
    minWidth: 230,
  },
  {
    id: 'actions',
    name: 'Acciones',
    width: '224px',
    minWidth: 224,
    justify: 'center',
    sortable: false,
    draggable: false,
    resizable: false,
  },
];

/**
 * Maestro de proveedores:
 * listado, creación, edición, perfil tributario
 * versionado, archivo y restauración.
 */
export const SuppliersView = (): JSX.Element => {
  const router = useRouter();
  const { sendNotification } = useContext(Context);
  const { canOperation, storeId } = useAccess();
  const [sessionUser] = useUser('');
  const sessionUserId = (sessionUser as { id?: string | null } | null | undefined)?.id;
  // Mismo ámbito que leen órdenes y facturas: comercio y usuario de la sesión.
  const catalogPrefillKey = storeId && sessionUserId ? `supplier-catalog-purchase-prefill:${storeId}:${sessionUserId}` : null;

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<ThirdPartyStatus>('ACTIVE');

  const [page, setPage] = useState(1);

  const [productSupplier, setProductSupplier] = useState<ThirdParty | null>(null);
  const [dialog, setDialog] = useState<SupplierDialogState | null>(null);
  const [savedBurst, setSavedBurst] = useState<SavedBurst | null>(null);

  const startPurchaseFromCatalog = (unitIds: string[]) => {
    if (!productSupplier || unitIds.length === 0 || !catalogPrefillKey) {return;}
    sessionStorage.setItem(catalogPrefillKey, JSON.stringify({ flow: 'ORDER', thirdPartyId: productSupplier.id, unitIds }));
    setProductSupplier(null);
    router.push('/purchases/orders?catalog=1');
  };

  const startDirectPurchaseFromCatalog = (unitIds: string[]) => {
    if (!productSupplier || unitIds.length === 0 || !catalogPrefillKey) {return;}
    sessionStorage.setItem(catalogPrefillKey, JSON.stringify({ flow: 'DIRECT', thirdPartyId: productSupplier.id, unitIds }));
    setProductSupplier(null);
    router.push('/purchases/invoices?catalog=1');
  };

  const list = useThirdParties({
    search,
    role: 'SUPPLIER',
    status,
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });

  const mutations = useThirdPartyMutations();

  const busyList = list.loading;

  const totalPages = Math.max(1, Math.ceil(list.total / PAGE_SIZE));

  const paginationItems = useMemo(
    () => Array.from({ length: totalPages }, (_, index) => index + 1),
    [totalPages],
  );

  const tablePagination = useMemo(
    () => ({
      currentPage: Math.min(page, totalPages),
      totalPages,
      pageSize: PAGE_SIZE,
      mode: 'server' as const,
    }),
    [page, totalPages],
  );

  /**
   * Corrige la página cuando disminuye
   * el total de proveedores disponibles.
   */
  useEffect(() => {
    if (!busyList && !list.errorMessage && page > totalPages) {
      setPage(totalPages);
    }
  }, [busyList, list.errorMessage, page, totalPages]);

  const goToPage = (value: number): void => {
    if (
      busyList ||
      !Number.isInteger(value) ||
      value < 1 ||
      value > totalPages
    ) {
      return;
    }

    setPage(value);
  };

  const previousPage = (): void => {
    goToPage(page - 1);
  };

  const nextPage = (): void => {
    goToPage(page + 1);
  };

  const handleSearch = (value: string): void => {
    setSearch(value);
    setPage(1);
  };

  const handleStatus = (value: ThirdPartyStatus): void => {
    setStatus(value);
    setPage(1);
  };

  const notify = (success: boolean, description: string): void => {
    sendNotification({
      title: success ? 'Proveedores' : 'No se pudo completar la operación',
      description,
      backgroundColor: success ? 'success' : 'error',
    });
  };

  const save = async (
    values: SupplierFormValues,
    supplier: ThirdParty | null,
  ): Promise<SupplierSaveOutcome> => {
    const result = supplier
      ? await mutations.updateThirdParty(supplier.id, toInput(values))
      : await mutations.createThirdParty(toInput(values), toFlags(values));

    if (!result?.success) {
      // Los errores de un campo los muestra el formulario junto al campo; el resto, como aviso.
      if (!fieldOfServerError(result?.code, result?.message)) {
        notify(false, result?.message ?? 'Error inesperado');
      }
      return { success: false, code: result?.code ?? null, message: result?.message ?? null };
    }
    // El alta se confirma con la microinteracción (SupplierSavedBurst); la edición, con el aviso.
    if (supplier) {notify(true, 'Proveedor guardado');}
    return { success: true };
  };

  const scheduleProfile = async (
    supplier: ThirdParty,
    values: SupplierFormValues,
    validFrom: string,
    reason: string,
  ): Promise<boolean> => {
    const result = await mutations.scheduleTaxProfile(supplier.id, {
      ...toFlags(values),
      validFrom,
      reason,
    });

    notify(
      Boolean(result?.success),
      result?.success
        ? `Perfil tributario programado desde ${validFrom}`
        : (result?.message ?? 'Error inesperado'),
    );

    return Boolean(result?.success);
  };

  const toggleArchive = async (supplier: ThirdParty): Promise<void> => {
    const isActive = supplier.status === 'ACTIVE';

    const result = isActive
      ? await mutations.archiveThirdParty(supplier.id)
      : await mutations.restoreThirdParty(supplier.id);

    notify(
      Boolean(result?.success),
      result?.success
        ? isActive
          ? 'Proveedor archivado'
          : 'Proveedor restaurado'
        : (result?.message ?? 'Error inesperado'),
    );
  };

  const renderTaxProfile = (supplier: ThirdParty): JSX.Element => {
    const profile = supplier.currentProfile;

    if (!profile) {
      return (
        <CopyableValue icon='IconInfo' label={`perfil tributario de ${supplier.name}`} value="Sin perfil tributario">
          <StatusTag label="Sin perfil tributario" size="sm" tone="pending" />
        </CopyableValue>
      );
    }

    return (
      <div className={styles.tags}>
        <CopyableValue icon='IconInvoice' label={`responsabilidad de IVA de ${supplier.name}`} value={profile.vatResponsible ? 'Responsable de IVA' : 'No responsable de IVA'}>
          <StatusTag
            label={profile.vatResponsible ? 'Responsable de IVA' : 'No responsable de IVA'}
            size="sm"
            tone={profile.vatResponsible ? 'success' : 'pending'}
          />
        </CopyableValue>

        {profile.simpleRegime && (
          <CopyableValue icon='IconLedgerEntry' label={`régimen tributario de ${supplier.name}`} value="SIMPLE"><StatusTag label="SIMPLE" size="sm" tone="progress" /></CopyableValue>
        )}

        {profile.largeTaxpayer && (
          <CopyableValue icon='IconUser' label={`clasificación tributaria de ${supplier.name}`} value="Gran contribuyente"><StatusTag label="Gran contribuyente" size="sm" tone="progress" /></CopyableValue>
        )}

        {profile.selfWithholder && (
          <CopyableValue icon='IconLedgerEntry' label={`retención de ${supplier.name}`} value="Autorretenedor"><StatusTag label="Autorretenedor" size="sm" tone="progress" /></CopyableValue>
        )}
      </div>
    );
  };

  const renderActions = (supplier: ThirdParty): JSX.Element => {
    const isActive = supplier.status === 'ACTIVE';

    const archiveOperation = isActive
      ? 'archiveThirdParty'
      : 'restoreThirdParty';

    return (
      <div className={styles.actions}>
        {canOperation('supplierProducts', 'QUERY') && <Button onClick={() => setProductSupplier(supplier)}>Productos</Button>}
        {canOperation('updateThirdParty') && (
          <button
            aria-label={`Editar ${supplier.name}`}
            className={styles.link}
            disabled={mutations.saving}
            onClick={() =>
              setDialog({
                mode: 'edit',
                supplier,
              })
            }
            type="button"
          >
            <Icon icon="IconEdit" size={25} color="var(--color-primary-red)" />
          </button>
        )}

        {canOperation(archiveOperation) && (
          <button
            aria-label={`${
              isActive ? 'Archivar' : 'Restaurar'
            } ${supplier.name}`}
            className={styles.link}
            disabled={mutations.saving}
            onClick={() => {
              void toggleArchive(supplier);
            }}
            type="button"
          >
            <Icon icon={isActive ? 'IconArchive' : 'IconRestore'} size={25} color="var(--color-primary-red)" />

          </button>
        )}
      </div>
    );
  };

  const renderBody: ComponentProps<typeof Table>['renderBody'] = (
    data: ThirdParty[],
    _titles,
    indexFirstElem,
  ) => {
    return data.map((supplier, index) => {
      const row = indexFirstElem + index;

      const document = [
        supplier.docType,
        `${supplier.docNumber}${
          supplier.dv !== null && supplier.dv !== undefined && supplier.dv !== '' ? `-${supplier.dv}` : ''
        }`,
      ]
        .filter(Boolean)
        .join(' ');

      return (
        <div className={styles.supplierRow} key={supplier.id} role="row">
          <TableCell row={row} col={0}>
            <div className={styles.cellContent}>
              <CopyableValue icon='IconUser' label={`nombre de ${supplier.name}`} value={supplier.name}>
                <Text weight="bold">{supplier.name}</Text>
              </CopyableValue>

              {supplier.tradeName && (
                <CopyableValue icon='IconStore' label={`nombre comercial de ${supplier.name}`} value={supplier.tradeName}>
                  <Text color="gray-dark" size="sm">{supplier.tradeName}</Text>
                </CopyableValue>
              )}
            </div>
          </TableCell>

          <TableCell row={row} col={1}>
            <CopyableValue icon='IconFingerPrint' label={`documento de ${supplier.name}`} value={document}><Text>{document}</Text></CopyableValue>
          </TableCell>

          <TableCell row={row} col={2}>
            <div className={styles.cellContent}>
              {supplier.contactName && (
                <CopyableValue icon='IconUser' label={`contacto de ${supplier.name}`} value={supplier.contactName}>
                  <Text weight="bold" size="sm">{supplier.contactName}</Text>
                </CopyableValue>
              )}

              {supplier.phone && <CopyableValue icon='IconPhone' label={`teléfono de ${supplier.name}`} value={supplier.phone}><Text size="sm">{supplier.phone}</Text></CopyableValue>}

              {supplier.email && (
                <CopyableValue icon='IconEmail' label={`correo de ${supplier.name}`} value={supplier.email}>
                  <Text color="gray-dark" size="sm">{supplier.email}</Text>
                </CopyableValue>
              )}

              {!supplier.contactName && !supplier.phone && !supplier.email && (
                <Text color="gray-dark" size="sm">
                  Sin contacto
                </Text>
              )}
            </div>
          </TableCell>

          <TableCell row={row} col={3}>
            {(() => {
              const paymentTerm = supplier.paymentTermDays ? `${supplier.paymentTermDays} días` : 'Contado';
              return <CopyableValue icon='time' label={`plazo de pago de ${supplier.name}`} value={paymentTerm}><Text>{paymentTerm}</Text></CopyableValue>;
            })()}
          </TableCell>

          <TableCell row={row} col={4}>
            {renderTaxProfile(supplier)}
          </TableCell>

          <TableCell row={row} col={5}>
            {renderActions(supplier)}
          </TableCell>
        </div>
      );
    });
  };

  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <div className={styles.heading}>
          <Text as="h1" size="xl" weight="bold">
            Proveedores
          </Text>

          <Text color="gray-dark">
            Administra tus proveedores, condiciones de pago y responsabilidades
            tributarias.
          </Text>
        </div>

        {canOperation('createThirdParty') && (
          <Button
            primary
            onClick={() => {
              setDialog({ mode: 'create' });
            }}
          >
            Nuevo proveedor
          </Button>
        )}
      </header>

      <div className={styles.toolbar}>
        <InputQuery
          dataForm={{ search }}
          handleChange={(event) => {
            handleSearch(event.target.value);
          }}
          placeholder="Buscar por nombre o documento"
        />

        <div
          aria-label="Estado del proveedor"
          className={styles.tabs}
          role="group"
        >
          {(['ACTIVE', 'ARCHIVED'] as const).map((value) => (
            <button
              aria-pressed={status === value}
              className={styles.tab}
              key={value}
              onClick={() => handleStatus(value)}
              type="button"
            >
              {value === 'ACTIVE' ? 'Activos' : 'Archivados'}
            </button>
          ))}
        </div>

        <StatusTag
          label={`${list.total} ${
            list.total === 1 ? 'proveedor' : 'proveedores'
          }`}
          size="sm"
          tone="progress"
        />
      </div>

      {list.errorMessage && (
        <p className={styles.error} role="alert">
          {list.errorMessage}
        </p>
      )}

      <div className={styles.tableContainer}>
        <Table
          titles={TABLE_COLUMNS}
          data={list.items}
          loading={busyList}
          renderBody={renderBody}
          pagination={tablePagination}
          columnStorageKey="suppliers-table-layout-v1"
          enableColumnDrag
          enableColumnResize
          enableKeyboardNav
          enableColumnFormatting={false}
          reorderBodyChildren
        />

        {busyList && (
          <div className={styles.empty} role="status">
            <Text color="gray-dark" size="sm">
              Cargando proveedores...
            </Text>
          </div>
        )}

        {!busyList && !list.errorMessage && list.items.length === 0 && (
          <div className={styles.empty} role="status">
            <Text weight="bold">
              {search
                ? 'No encontramos proveedores'
                : status === 'ARCHIVED'
                  ? 'No hay proveedores archivados'
                  : 'Aún no hay proveedores'}
            </Text>

            <Text color="gray-dark" size="sm">
              {search
                ? 'Intenta buscar por otro nombre o documento.'
                : status === 'ARCHIVED'
                  ? 'Los proveedores archivados aparecerán aquí.'
                  : 'Agrega tu primer proveedor para comenzar.'}
            </Text>
          </div>
        )}

        {totalPages > 1 && (
          <footer className={styles.pagination}>
            <Text color="gray-dark" size="sm">
              Mostrando {list.items.length > 0 ? (page - 1) * PAGE_SIZE + 1 : 0}
              {' – '}
              {list.items.length > 0
                ? Math.min(
                    (page - 1) * PAGE_SIZE + list.items.length,
                    list.total,
                  )
                : 0}
              {' de '}
              {list.total} proveedores
            </Text>

            <Pagination
              currentPage={Math.min(page, totalPages)}
              items={paginationItems}
              size="sm"
              loading={busyList}
              isVisableButtons
              isVisableButtonLeft={page > 1}
              isVisableButtonRight={page < totalPages}
              handleOnClick={(value) => {
                if (!busyList) {
                  goToPage(value);
                }
              }}
              handlePrevPage={() => {
                if (!busyList && page > 1) {
                  previousPage();
                }
              }}
              handleNextPage={() => {
                if (!busyList && page < totalPages) {
                  nextPage();
                }
              }}
            />
          </footer>
        )}
      </div>

      {productSupplier && <SupplierProductsDialog onStartDirectPurchase={canOperation('registerDirectPurchase') ? startDirectPurchaseFromCatalog : undefined} onStartPurchase={canOperation('createPurchaseOrder') ? startPurchaseFromCatalog : undefined} supplier={productSupplier} onClose={() => setProductSupplier(null)} />}
      <SupplierDialog
        onClose={() => setDialog(null)}
        onScheduleProfile={scheduleProfile}
        onSubmit={save}
        onSaved={(values, mode) => {
          if (mode === 'create') {setSavedBurst(current => ({ seq: (current?.seq ?? 0) + 1, name: values.name.trim() }));}
        }}
        state={dialog}
        submitting={mutations.saving}
      />
      <SupplierSavedBurst burst={savedBurst} />
    </section>
  );
};
