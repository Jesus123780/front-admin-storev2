import { Suspense } from 'react'

import CashManagementPage from '../../../container/finance/cash'
import { CashPageSkeleton } from '../../../container/finance/cash/CashSkeleton'

export default function Page() {
  return (
    <Suspense fallback={<CashPageSkeleton />}>
      <CashManagementPage />
    </Suspense>
  )
}
