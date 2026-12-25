import { Skeleton } from 'pkg-components'

import styles from './cash-management.layout.module.css'

/** Hueco de las tarjetas de caja mientras se consulta. */
export const RegisterListSkeleton = () => (
  <div aria-busy='true' aria-label='Consultando cajas' className={styles.registerList} role='status'>
    {[0, 1, 2].map(item => <Skeleton borderRadius='12px' height={72} key={item} />)}
  </div>
)

/** Hueco de un panel: título y bloques de contenido. */
export const PanelSkeleton = ({ label = 'Consultando caja' }: { label?: string }) => (
  <div aria-busy='true' aria-label={label} className={styles.card} role='status'>
    <Skeleton borderRadius='8px' height={24} width='40%' />
    <Skeleton borderRadius='12px' height={88} />
    <Skeleton borderRadius='12px' height={56} />
  </div>
)

/** Página completa: conserva la distribución final para que nada salte al cargar. */
export const CashPageSkeleton = () => (
  <div className={styles.page}>
    <Skeleton borderRadius='8px' height={56} width='min(100%, 420px)' />
    <Skeleton borderRadius='10px' height={48} />
    <div className={styles.workspace}>
      <RegisterListSkeleton />
      <PanelSkeleton />
    </div>
  </div>
)
