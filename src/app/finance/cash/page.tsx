import { Suspense } from 'react'

import CashManagementPage from '../../../container/finance/cash'

export default function Page() {
  return (
    <Suspense fallback={<p>Cargando caja…</p>}>
      <CashManagementPage />
    </Suspense>
  )
}
