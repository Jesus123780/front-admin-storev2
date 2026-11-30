import type { Metadata } from 'next'

import SalesReconciliation from '@/container/orders/reconciliation'
import { BRAND_NAME } from '@/utils/brand'
export const metadata: Metadata = { title:`Conciliación financiera | ${BRAND_NAME}`,description:'Auditoría de ventas registradas' }
export default function Page(){return <SalesReconciliation/>}
