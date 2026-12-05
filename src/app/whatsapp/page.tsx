import React from 'react'

import { FeatureGate } from '@/container/rewards/FeatureGate'
import WhatsAppDashboard from '@/container/whatsapp/components/WhatsAppDashboard'

const whatsAppDashboard = () => {
  return (
    <FeatureGate feature='whatsapp.access'>
      <WhatsAppDashboard />
    </FeatureGate>
  )
}

export default whatsAppDashboard
