'use client'

import { useRouter } from 'next/navigation'
import { useOrderBoardHistory } from 'npm-pkg-hook'
import { StatusHistoryCard } from 'pkg-components'
import React from 'react'

import { useAccess } from '@/context/AccessContext'

/** Status changes of this order, loaded with the page so they are always visible. */
export function StatusHistory ({ saleReference, id }: { saleReference: string, id?: string }) {
  const router = useRouter()
  const { can } = useAccess()
  const history = useOrderBoardHistory({ pCodeRef: saleReference, enabled: saleReference.length > 0, pageSize: 10 })
  return (
    <StatusHistoryCard
      id={id}
      collapsible
      items={history.items}
      loading={history.loading}
      loadingMore={history.loadingMore}
      error={history.error}
      totalRecords={history.totalRecords}
      hasMore={history.hasMore}
      onRetry={() => { void history.refresh() }}
      onLoadMore={() => { void history.loadMore() }}
      onViewEmployee={can('employees', 'read') ? employeeId => router.push(`/management/employees/${encodeURIComponent(employeeId)}`) : undefined}
    />
  )
}
