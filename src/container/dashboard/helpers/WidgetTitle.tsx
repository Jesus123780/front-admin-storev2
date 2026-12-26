import { Icon } from 'pkg-components'

import { DASHBOARD_WIDGETS } from './dashboardCatalog'
import styles from './styles.module.css'

/** Título de un widget, con su icono cuando el catálogo lo pide. */
export const WidgetTitle = ({ title, size }: { title: string, size: number }) => {
  const info = Object.values(DASHBOARD_WIDGETS).find(widget => widget.iconInTitle && widget.title === title)
  if (!info) {return <>{title}</>}
  return (
    <span className={styles.widgetTitle}>
      <Icon color='currentColor' icon={info.icon} size={size} />
      {title}
    </span>
  )
}
