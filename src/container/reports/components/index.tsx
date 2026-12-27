import {
    Column,
    Divider,
    getGlobalStyle,
    HeaderSteps,
    Text
} from 'pkg-components'
import React from 'react'

import { ChatStatistic } from '@/container/ChatStatistic'
import { ReportDownloadsPanel } from '@/container/reports/components/ReportDownloadsPanel'

import { useComponentAnalytics } from '../context'

export const ComponentsReports = () => {
    const {
        active,
        COMPONENTS_STEPS,
        descriptionHeaders,
        setActive
    } = useComponentAnalytics()

    const components: { [key: number]: React.ReactNode } = {
        0: <ChatStatistic />,
        1: <ReportDownloadsPanel />,
    }

    return (
        <Column>
            <HeaderSteps
                steps={COMPONENTS_STEPS}
                active={active}
                setActive={setActive}
            />
            <Divider marginTop={getGlobalStyle('--spacing-md')} />
            <Column style={{ padding: `0 ${getGlobalStyle('--spacing-xl')}` }}>
                <Text as='h2' size='2xl' weight='semibold'>
                    {descriptionHeaders[active].title}
                </Text>
                <Text as='p' color='gray-dark' size='md'>
                    {descriptionHeaders[active].description}
                </Text>
            </Column>

            <Divider marginTop={getGlobalStyle('--spacing-xl')} />
            {components[active]}
        </Column>
    )
}
