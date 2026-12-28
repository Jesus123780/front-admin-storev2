'use client'

import { useApolloClient } from '@apollo/client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ConfigurationScope,
  useGetConfigurationEvents,
  useStoreTaxProfile,
  useTaxCategories,
  useUnclassifiedProducts
} from 'npm-pkg-hook'
import {
  AlertInfo,
  AwesomeModal,
  ChangeHistory,
  getGlobalStyle,
  SettingsPanel,
  type SettingsValue,
  Text
} from 'pkg-components'
import { MODAL_SIZES } from 'pkg-components/stories/organisms/AwesomeModal/constanst'
import React, {
  useCallback, useContext, useEffect, useMemo, useRef, useState
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import { FiscalSetupCard, type TaxDecision } from '../../fiscal/FiscalSetupCard'
import { useFiscalSetup } from '../../fiscal/useFiscalSetup'
import { describeRegime } from '../../product/tax/taxPreview'
import { type RawConfigurationEvent, toHistoryEntries } from '../history'
import { useScopedSettings } from '../hooks/useScopedSettings'
import {
  STORE_SETTINGS_COMPONENT,
  STORE_SETTINGS_DEFAULTS,
  STORE_SETTINGS_SECTIONS
} from './schema'
import {
  impactChangeOf,
  TAX_PROFILE_IMPACT,
  type TaxProfileImpact,
  taxProfileImpactSummary
} from './taxProfileImpact'
import {
  TAX_RATE_ALERTS,
  type TaxCategoryAlert,
  taxRateAlertNotices
} from './taxRateAlerts'
import {
  buildTaxSection,
  fiscalChangeSummary,
  fiscalResetSummary,
  keysForPreferencesReset,
  merchantActivityOf,
  TAX_SECTION_ID,
  taxActivationMessage,
  taxSettingChanges,
  taxSettingGuard,
  UNCLASSIFIED_PRODUCTS_HREF,
  unclassifiedProductsNotice
} from './taxSettings'

const HISTORY_LIMIT = 20

/**
 * Store-wide settings. Visible and editable only by the owner (SUPERADMIN);
 * the backend rejects STORE writes from any other member.
 */
/** Rótulo visible del ajuste para el aviso de error; la clave técnica solo si no está en el esquema. */
const fieldLabel = (sections: ReadonlyArray<{ fields: ReadonlyArray<{ key: string, label: string }> }>, key: string): string =>
  sections.flatMap(section => section.fields).find(field => field.key === key)?.label ?? key

export default function GeneralSettings () {
  const router = useRouter()
  const { isOwner, ready, loading: accessLoading } = useAccess()
  const { values, status, loading, onChange, customizedKeys, storedKeys, resetting, resetKeys, failures, dismissFailure } = useScopedSettings({
    scope: ConfigurationScope.STORE,
    componentName: STORE_SETTINGS_COMPONENT,
    defaults: STORE_SETTINGS_DEFAULTS,
    skip: !isOwner
  })

  const { events, loading: historyLoading, refetch: refetchHistory } = useGetConfigurationEvents({
    scope: ConfigurationScope.STORE,
    componentName: STORE_SETTINGS_COMPONENT,
    limit: HISTORY_LIMIT,
    skip: !isOwner,
    fetchPolicy: 'cache-and-network'
  })

  const { sendNotification } = useContext(Context)
  const { categories } = useTaxCategories({ skip: !isOwner })
  const { profile, refetch: refetchTaxProfile } = useStoreTaxProfile({ skip: !isOwner })
  // H-02/H-04: qué falta definir y la declaración del documento al comprador.
  const { taxDecisionRequired, taxDecisionBlocksSales, buyerDocument, failed: fiscalSetupFailed, refetch: refetchFiscalSetup } = useFiscalSetup({ skip: !isOwner })
  // R4.01 (PRD-19): productos que heredan la categoría por defecto sin haberla elegido.
  const { unclassified } = useUnclassifiedProducts({ skip: !isOwner })
  const unclassifiedNotice = unclassifiedProductsNotice(unclassified?.total, unclassified?.inheritedTaxCode, categories)
  const openUnclassifiedProducts = (event: React.MouseEvent<HTMLAnchorElement>): void => {
    if (event.defaultPrevented || (event.type === 'auxclick' && event.button !== 1)) {return}
    event.preventDefault()
    router.push(UNCLASSIFIED_PRODUCTS_HREF)
  }

  // La sección fiscal depende del catálogo, la actividad elegida y el régimen legal.
  const activity = typeof values.taxActivity === 'string' ? values.taxActivity : null
  // CIIU del perfil legal: activity derivada si taxActivity no está configurado.
  const merchant = useMemo(() => merchantActivityOf(profile), [profile])
  // C1: responsable de IVA efectivo que resuelve el back (ausente con un paquete de hooks anterior → se deriva del régimen).
  const vatResponsible = (profile as { vatResponsible?: boolean | null } | null | undefined)?.vatResponsible ?? null
  const sections = useMemo(
    () => STORE_SETTINGS_SECTIONS.map(section => section.id === TAX_SECTION_ID
      ? buildTaxSection({ categories, activity, regime: profile?.regime, vatResponsible, merchant })
      : section),
    [activity, categories, merchant, profile?.regime, vatResponsible]
  )

  // Cambio fiscal pendiente de confirmar (sube el precio cobrado), o reset con claves fiscales (H6).
  const [pendingChange, setPendingChange] = useState<
    { key: string, value: SettingsValue, message: string } | { resetKeys: string[], message: string } | null
  >(null)

  // R10.03 (PRF-12): conteo de productos por código antes/después, simulado en el back.
  const client = useApolloClient()
  // C6 (R4.10): tarifas del catálogo por renovar o vencidas; solo con impuestos activos.
  const clientRef = useRef(client)
  clientRef.current = client
  const [rateNotices, setRateNotices] = useState<string[]>([])
  const taxEnabled = values.taxEnabled === true
  useEffect(() => {
    if (!isOwner || !taxEnabled) {
      setRateNotices(current => (current.length === 0 ? current : []))
      return undefined
    }
    let active = true
    clientRef.current.query<{ taxCategories: TaxCategoryAlert[] }>({ query: TAX_RATE_ALERTS, fetchPolicy: 'network-only' })
      .then(({ data }) => { if (active) {setRateNotices(taxRateAlertNotices(data?.taxCategories))} })
      // Sin el catálogo no hay aviso; la configuración sigue disponible.
      .catch(() => undefined)
    return () => { active = false }
  }, [isOwner, taxEnabled])
  const [impactText, setImpactText] = useState<string | null>(null)
  const impactRequest = useRef(0)
  const requestImpact = useCallback((values: Record<string, unknown>) => {
    const request = ++impactRequest.current
    setImpactText(null)
    const change = impactChangeOf(values)
    if (change === null) {return}
    client.query<{ taxProfileImpact: TaxProfileImpact }>({ query: TAX_PROFILE_IMPACT, variables: { change }, fetchPolicy: 'network-only' })
      .then(({ data }) => { if (request === impactRequest.current) {setImpactText(taxProfileImpactSummary(data?.taxProfileImpact, categories))} })
      // Sin simulación el modal conserva el resumen antes/después de R4.07.
      .catch(() => undefined)
  }, [categories, client])

  const applyChange = useCallback((key: string, value: SettingsValue) => {
    if (key === 'taxEnabled' && value === true && values.taxEnabled !== true) {
      sendNotification({ title: 'Impuestos activados', description: taxActivationMessage(unclassifiedNotice), backgroundColor: 'warning' })
    }
    for (const [changedKey, changedValue] of taxSettingChanges(key, value, values, categories, profile?.regime, vatResponsible)) {
      onChange(changedKey, changedValue)
    }
  }, [categories, onChange, profile?.regime, sendNotification, unclassifiedNotice, values, vatResponsible])

  const handleChange = useCallback((key: string, value: SettingsValue) => {
    const guard = taxSettingGuard(key, value, values, merchant?.activity)
    if (guard !== null && 'error' in guard) {
      sendNotification({ title: 'Impuestos no activados', description: guard.error, backgroundColor: 'error' })
      return
    }
    // R4.07: todo cambio de taxEnabled/taxActivity/taxDefaultCode se confirma mostrando antes y después.
    const summary = fiscalChangeSummary(key, value, values, categories)
    if (guard === null && summary === null) {
      applyChange(key, value)
      return
    }
    // R4.01: al activar impuestos la confirmación también muestra los productos sin clasificar.
    const message = [summary, guard?.confirm, key === 'taxEnabled' && value === true ? unclassifiedNotice : null]
      .filter(Boolean).join(' ')
    setPendingChange({ key, value, message })
    requestImpact({ [key]: value })
  }, [applyChange, categories, merchant?.activity, requestImpact, sendNotification, unclassifiedNotice, values])

  // R4.09: "Restablecer todo" no apaga ni cambia la configuración fiscal.
  const taxSectionKeys = useMemo(
    () => sections.find(section => section.id === TAX_SECTION_ID)?.fields.map(field => field.key) ?? [],
    [sections]
  )

  // H6 (R4.07): restablecer claves fiscales pasa por la misma confirmación antes → después.
  const handleReset = useCallback((keys: string[]) => {
    const toReset = keysForPreferencesReset(keys, taxSectionKeys)
    const message = fiscalResetSummary(toReset, values, STORE_SETTINGS_DEFAULTS, categories)
    if (message === null) {
      void resetKeys(toReset)
      return
    }
    // H-04: restablecer deja los impuestos sin definir; un responsable no puede hacer así su primera venta.
    const leavesUndefined = taxDecisionRequired && toReset.includes('taxEnabled')
    setPendingChange({ resetKeys: toReset, message: leavesUndefined ? `${message} Quedarán sin definir: las ventas se registrarán sin impuesto y, si aún no has vendido, no podrás hacerlo hasta definirlos.` : message })
    requestImpact(Object.fromEntries(toReset.map(key => [key, STORE_SETTINGS_DEFAULTS[key] ?? null])))
  }, [categories, requestImpact, resetKeys, taxDecisionRequired, taxSectionKeys, values])

  const taxDecision = values.taxEnabled === true ? 'YES' : storedKeys.includes('taxEnabled') ? 'NO' : null
  const decideTaxes = (decision: TaxDecision) => {
    // «No» sin definir coincide con el valor por defecto: se guarda directo para que quede escrito.
    if (decision === 'NO' && taxDecision === null) {onChange('taxEnabled', false)}
    else {handleChange('taxEnabled', decision === 'YES')}
  }

  const confirmPendingChange = () => {
    if (pendingChange !== null) {
      if ('resetKeys' in pendingChange) {void resetKeys(pendingChange.resetKeys)}
      else {applyChange(pendingChange.key, pendingChange.value)}
    }
    setPendingChange(null)
  }

  const history = useMemo(
    () => toHistoryEntries(events as RawConfigurationEvent[], sections),
    [events, sections]
  )

  // Refresh the trail after each confirmed save or reset.
  const savedCount = Object.values(status).filter(state => state === 'saved').length
  useEffect(() => {
    if (isOwner && (savedCount > 0 || !resetting)) {
      void refetchHistory()
      void refetchTaxProfile()
      void refetchFiscalSetup()
    }
  }, [isOwner, refetchHistory, refetchTaxProfile, refetchFiscalSetup, resetting, savedCount])

  if (ready && !isOwner) {
    return (
      <SettingsPanel
        description='Solo el propietario del comercio puede ver y modificar estos ajustes. Tus preferencias personales están en Mi perfil.'
        onChange={() => undefined}
        sections={[]}
        searchable={false}
        values={{}}
      />
    )
  }

  return (
    <SettingsPanel
      badge='Solo propietario'
      customizedKeys={customizedKeys}
      description='Ajustes que aplican a todo el comercio. Los cambios se guardan automáticamente.'
      loading={accessLoading || !ready || loading}
      onChange={handleChange}
      onReset={handleReset}
      resetting={resetting}
      sections={sections}
      status={status}
      values={values}
    >
      {Object.entries(failures).map(([key, reason]) => (
        <AlertInfo
          closeLabel='Cerrar aviso'
          key={key}
          message={reason}
          onClose={() => { dismissFailure(key) }}
          role='alert'
          title={`No se guardó «${fieldLabel(sections, key)}»`}
          type='error'
        />
      ))}
      <FiscalSetupCard
        buyerDocument={buyerDocument}
        blocksSales={taxDecisionBlocksSales}
        decisionRequired={taxDecisionRequired}
        loadFailed={fiscalSetupFailed}
        regimeText={describeRegime(profile?.regime, vatResponsible)}
        saving={status.taxEnabled === 'saving'}
        taxDecision={taxDecision}
        onDeclared={() => { void refetchFiscalSetup() }}
        onTaxDecision={decideTaxes}
      />
      {unclassifiedNotice && (
        <Text role='status'>
          {unclassifiedNotice}{' '}
          <Link
            href={UNCLASSIFIED_PRODUCTS_HREF}
            target='_self'
            onClick={openUnclassifiedProducts}
            onAuxClick={openUnclassifiedProducts}
          >
            Ver productos sin categoría fiscal
          </Link>
        </Text>
      )}
      {rateNotices.map(notice => <Text key={notice} role='status'>{notice}</Text>)}
      <ChangeHistory entries={history} loading={historyLoading} />
      <AwesomeModal
        btnCancel
        btnConfirm
        cancel='Cancelar'
        confirm='Continuar'
        customHeight='auto'
        footer
        header={false}
        onCancel={() => { setPendingChange(null) }}
        onConfirm={confirmPendingChange}
        onHide={() => { setPendingChange(null) }}
        padding='24px'
        question={false}
        show={pendingChange !== null}
        size={MODAL_SIZES.small}
        zIndex={getGlobalStyle('--z-index-high')}
      >
        <Text role='alertdialog'>{pendingChange?.message}</Text>
        {impactText !== null && <Text role='note'>{impactText}</Text>}
      </AwesomeModal>
    </SettingsPanel>
  )
}
