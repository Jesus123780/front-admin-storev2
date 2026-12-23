'use client'

import { useDateFormat } from 'npm-pkg-hook'
import {
  CollapsibleSection, Icon, Skeleton, Text
} from 'pkg-components'
import React, {
  type ComponentType, memo, useEffect, useMemo, useRef, useState
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import { useComponents } from '../context'
import { AddComponentModal } from '../helpers/AddComponentModal'
import { widgetInfo } from '../helpers/dashboardCatalog'
import { WIDGET_MARKER_ATTR } from '../helpers/dashboardMeasure'
import { type MobileWidgetEntry, planMobileWidgets } from '../helpers/mobileWidgets'
import { useDashboardWidgetActions } from '../helpers/useDashboardWidgetActions'
import { COMPONENT_MAP } from '../helpers/widgetCatalog'
import styles from './MobileDashboard.module.css'

type WidgetComponent = ComponentType<Record<string, unknown>>

/** Props every widget receives on mobile; widgets without a mobile variant ignore it. */
const MOBILE_WIDGET_PROPS = { variant: 'mobile' } as const

/**
 * Mounts its children when the placeholder approaches the viewport, then keeps them.
 * Charts below the fold do not query nor draw until the user scrolls towards them.
 */
const LazyMount = ({ height, children }: { height: number; children: React.ReactNode }) => {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const node = ref.current
    if (visible || !node) { return undefined }
    if (typeof IntersectionObserver === 'undefined') { setVisible(true); return undefined }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) { setVisible(true) }
    }, { rootMargin: '320px 0px' })
    observer.observe(node)
    return () => observer.disconnect()
  }, [visible])

  if (visible) { return <>{children}</> }
  return (
    <div ref={ref} className={styles.placeholder} style={{ minHeight: height }} aria-hidden='true'>
      <Skeleton height={height} width='100%' borderRadius='12px' />
    </div>
  )
}

const WidgetBody = ({ entry, Widget }: { entry: MobileWidgetEntry; Widget: WidgetComponent }) => (
  // Same marker as the desktop grid: widgets style their dashboard look from it.
  <div {...{ [WIDGET_MARKER_ATTR]: entry.id }} className={styles.marker}>
    <Widget {...MOBILE_WIDGET_PROPS} />
  </div>
)

const PrimaryCard = memo(({ entry, Widget }: { entry: MobileWidgetEntry; Widget: WidgetComponent }) => {
  const info = widgetInfo(entry.key)
  const body = <WidgetBody entry={entry} Widget={Widget} />
  return (
    <section
      aria-label={info.title}
      className={styles.card}
      data-span={entry.span}
      data-widget={entry.key}
    >
      {!entry.spec.selfLabelled && (
        <Text as='h2' className={styles.cardTitle} size='md' weight={600}>{info.title}</Text>
      )}
      {entry.spec.lazy ? <LazyMount height={entry.spec.placeholderHeight}>{body}</LazyMount> : body}
    </section>
  )
})
PrimaryCard.displayName = 'MobileDashboardPrimaryCard'

const SecondaryItem = memo(({ entry, Widget }: { entry: MobileWidgetEntry; Widget: WidgetComponent }) => {
  const info = widgetInfo(entry.key)
  // Mounted on the first open and kept: closing it again does not refetch.
  const [opened, setOpened] = useState(false)
  const [open, setOpen] = useState(false)
  return (
    <CollapsibleSection
      className={styles.secondaryItem}
      icon={info.icon}
      onOpenChange={(next) => { setOpen(next); if (next) { setOpened(true) } }}
      open={open}
      subtitle={info.description}
      title={info.title}
    >
      {opened ? <WidgetBody entry={entry} Widget={Widget} /> : null}
    </CollapsibleSection>
  )
})
SecondaryItem.displayName = 'MobileDashboardSecondaryItem'

const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1)

/**
 * Mobile dashboard: a prioritised feed (figures of the day in two columns, charts at full
 * width) and the administrative widgets on demand. It shares widgets, data, permissions and
 * the widget set with the desktop grid, but never reads nor writes desktop coordinates.
 */
export const MobileDashboard = () => {
  const {
    components,
    setComponents,
    registerComponent,
    unregisterComponent,
    removeComponentInstance,
    handleAddComponent,
    componentMap
  } = useComponents()
  const { canOperation } = useAccess()
  const canEditDashboard = canOperation('updateDashboardComponent')
  const [showAddModal, setShowAddModal] = useState(false)
  const { settings } = useDateFormat()

  const { addFromCatalog, removeWidget } = useDashboardWidgetActions({
    items: components,
    componentMap,
    setComponents,
    registerComponent,
    unregisterComponent,
    removeComponentInstance,
    handleAddComponent
  })

  const plan = useMemo(() => planMobileWidgets(
    components
      .map((item) => ({ id: item.id, key: item.componentKey ?? item.key ?? item.title ?? '', x: item.x, y: item.y }))
      .filter((item) => item.key !== '' && Boolean(componentMap[item.key] ?? COMPONENT_MAP[item.key]))
  ), [components, componentMap])

  const today = useMemo(() => capitalize(new Intl.DateTimeFormat(settings.locale || 'es-CO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: settings.timezone || undefined
  }).format(new Date())), [settings.locale, settings.timezone])

  const widgetOf = (key: string): WidgetComponent => (componentMap[key] ?? COMPONENT_MAP[key]) as WidgetComponent
  const isEmpty = plan.primary.length === 0 && plan.secondary.length === 0

  return (
    <div className={styles.root}>
      <header className={styles.header}>
        <div className={styles.headerCopy}>
          <Text as='h1' className={styles.heading} size='2xl' weight={700}>Resumen</Text>
          <Text as='p' className={styles.date} color='gray' size='sm'>{today}</Text>
        </div>
        {canEditDashboard && (
          <button
            aria-label='Agregar o quitar widgets'
            className={styles.manageButton}
            onClick={() => setShowAddModal(true)}
            type='button'
          >
            <Icon color='var(--color-icons-black)' icon='IconGrid' size={20} />
          </button>
        )}
      </header>

      {isEmpty && (
        <div className={styles.empty}>
          <Text as='p' size='md' weight={600}>Tu dashboard está vacío</Text>
          <Text as='p' color='gray' size='sm'>
            {canEditDashboard ? 'Agrega widgets con el botón de arriba.' : 'Aún no hay widgets en este dashboard.'}
          </Text>
        </div>
      )}

      {plan.primary.length > 0 && (
        <div className={styles.feed}>
          {plan.primary.map((entry) => (
            <PrimaryCard entry={entry} key={entry.id} Widget={widgetOf(entry.key)} />
          ))}
        </div>
      )}

      {plan.secondary.length > 0 && (
        <section aria-labelledby='dashboard-more' className={styles.more}>
          <Text as='h2' className={styles.moreTitle} id='dashboard-more' size='md' weight={600}>
            Más del comercio
          </Text>
          <div className={styles.moreList}>
            {plan.secondary.map((entry) => (
              <SecondaryItem entry={entry} key={entry.id} Widget={widgetOf(entry.key)} />
            ))}
          </div>
        </section>
      )}

      {canEditDashboard && (
        <AddComponentModal
          activeKeys={components.map((comp) => comp.componentKey ?? comp.key ?? comp.title ?? '')}
          componentMap={COMPONENT_MAP}
          onAdd={(key) => { void addFromCatalog(key) }}
          onHide={() => setShowAddModal(false)}
          onRemove={(key) => { void removeWidget(key) }}
          show={showAddModal}
        />
      )}
    </div>
  )
}
