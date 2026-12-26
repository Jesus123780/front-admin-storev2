import {
    useFormTools,
    useGetSalesAmountToday,
    useStore,
    useUpsertGoal
} from 'npm-pkg-hook'
import {
  AmountInput,
  AwesomeModal,
  Button,
  Column,
  getCurrencySymbol,
  getGlobalStyle,
  Icon,
  KmhGoalChart,
  numberFormat
} from 'pkg-components'
import React, { useContext, useState } from 'react'

import { formatCurrency } from '@/container/inventory/dashboard/utils/format'
import { Context } from '@/context/Context'

import styles from '../styles.module.css'

interface GoalProps {
    /** `mobile`: the amounts move out of the gauge as readable text. */
    variant?: 'mobile'
}

export const Goal = ({ variant }: GoalProps = {}) => {
    const isMobile = variant === 'mobile'
    const { sendNotification } = useContext(Context)

    const [dataStore] = useStore()

    const { dailyGoal } = dataStore || {}
    const [data, { loading }] = useGetSalesAmountToday()
    const [upsertGoal, { loading: loadingGoal }] = useUpsertGoal({ sendNotification })

    const [openModalGoal, setopenModalGoal] = useState(false)

    const handleOpenEditgoal = () => {
        return setopenModalGoal(!openModalGoal)
    }
    const [handleChange, handleSubmit, setDataValue, { dataForm }] = useFormTools({ sendNotification })

    const handleForm = (e: React.FormEvent<HTMLFormElement>): void => {
        return handleSubmit({
            event: e,
            action: async () => {
                await upsertGoal({ dailyGoal: Number(dataForm.dailyGoal) })
            }
        });
    };

    return (
        <Column
            className={isMobile ? `${styles.goalContainer} ${styles.goalMobile}` : styles.goalContainer}
            justifyContent='center'
            alignItems='center'
        >
            <AwesomeModal
                show={openModalGoal}
                onHide={handleOpenEditgoal}
                title="Meta de ventas del día"
                size='small'
                padding={getGlobalStyle('--spacing-md')}
                height='200px'
                footer={false}
                onCancel={handleOpenEditgoal}
            >
                <form onSubmit={handleForm}>
                    <AmountInput
                        allowDecimals={true}
                        decimalsLimit={2}
                        disabled={false}
                        label='Monto de meta diaria *'
                        name='dailyGoal'
                        placeholder={String(numberFormat(dataForm?.dailyGoal) ?? 0)}
                        onValueChange={(value) => {
                            handleChange({
                                target: {
                                    name: 'dailyGoal',
                                    value: String(value ?? '')
                                }
                            })
                        }}
                        prefix={getCurrencySymbol()}
                        value={dataForm?.dailyGoal}
                    />
                    <Button
                        type='submit'
                        width='100%'
                        disabled={loading}
                        loading={loading || loadingGoal}
                        primary={true}
                    >
                        Guardar
                    </Button>
                </form>
            </AwesomeModal>

            {/* <Column className={styles.goal_chart_action}>
                <button onClick={handleOpenEditgoal} className={styles.goal_chart_action_button}>
                    <Icon icon='IconDost' />
                </button>
            </Column> */}
            <KmhGoalChart
                current={loading ? 0 : data?.total}
                goal={loading ? 0 : Number(dailyGoal ?? 0)}
                chartType="semicircle"
                moneyFormat
                numberFormat={formatCurrency}
                variant="card"
                className={styles.goal}
                chartClassName={styles.gauge}
                tone="success"
                responsive
                size={280}
                strokeWidth={14}
                showTicks
                tickCount={10}
                showProgressIndicator
                showGoalMarker
                animated
                animationDuration={1200}
                animationEasing="ease-in-out"
                caption={isMobile
                    ? <span className={styles.goalCaption}><Icon color='currentColor' icon='IconGauge' size={18} />Objetivo de ventas</span>
                    : 'Objetivo de ventas'}
                description={isMobile
                    ? `${formatCurrency(loading ? 0 : (data?.total ?? 0))} de ${formatCurrency(Number(dailyGoal ?? 0))}`
                    : 'Progreso del día'}
                showValue={!isMobile}
            />
        </Column>
    )
}
