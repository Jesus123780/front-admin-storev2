'use client'
import { useRouter } from 'next/navigation'
import {
    useColorByLetters,
    useStore,
    useUser
} from 'npm-pkg-hook'
import { Text } from 'pkg-components'
import React, { useCallback } from 'react'

import styles from '../styles.module.css'

export const DishStore = () => {
    const [dataStore] = useStore()
    const [dataUser] = useUser()
    const router = useRouter()

    const { email } = dataUser ?? {
        email: null
    }

    const {
        storeName,
        idStore
    } = dataStore ?? {
        storeName: null,
        idStore: null
    }
    const nameStore = storeName?.replace(/\s/g, '-').toLowerCase()
    const displayText = String(nameStore).substring(0, 2).toUpperCase()

    const handleCardClick = useCallback(() => {
        if (nameStore && idStore) {
            router.push(`/dashboard/${nameStore}/${idStore}`)
        } else {
            router.push('/dashboard')
        }
    }, [router, nameStore, idStore])
    const userEmail = email
    const {
        color,
        bgColor,
        borderColor
      } = useColorByLetters({
        value: nameStore ?? 'Store',
      })
    return (
        <div onClick={handleCardClick} className={styles.main__card} role="button" tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleCardClick() } }}
        >
            <div className={styles['main__user-email']}>
                <div
                    aria-hidden="true"
                    className={styles.image_profile}
                    style={{
                        backgroundColor: bgColor,
                        color: color,
                        borderColor: `${borderColor}50`,
                    }}
                >
                    {displayText}
                </div>
                <div className={styles.main__info}>
                    <Text size="sm" color="gray">Bienvenido</Text>
                    <Text size="xl" weight="bold" className={styles.main__store} title={storeName ?? ''}>
                        {storeName || ''}
                    </Text>
                    <Text size="sm" color="gray" className={styles.main__email} title={userEmail ?? email ?? ''}>
                        {userEmail ?? email}
                    </Text>
                </div>
            </div>
        </div>
    )
}
