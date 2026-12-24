import { Suspense } from 'react'

import { TablesFloor } from '@/container/tables'

/** Salón: operational view of the tables (configuration stays in Tienda → mesas). */
const TablesPage = () => (
  <Suspense fallback={<p>Cargando salón…</p>}>
    <TablesFloor />
  </Suspense>
)

export default TablesPage
