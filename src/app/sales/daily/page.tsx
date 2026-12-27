'use client'

import { Column, getGlobalStyle } from 'pkg-components'
import React from 'react'

import { ChatStatistic } from '@/container/ChatStatistic'
import { ProfitDayCard } from '@/container/main/components/main.profitDayCard'
import { SalesDay } from '@/container/main/components/main.salesDay'

const SalesDaily = () => {
  return (
    <Column
      style={{
        maxWidth: getGlobalStyle('--width-max-desktop'),
        margin: '0 auto',
        padding: getGlobalStyle('--spacing-md')
      }}
    >
      <SalesDay showProfit={false} />
      <ProfitDayCard />
      <ChatStatistic />
    </Column>
  )
}

export default SalesDaily
