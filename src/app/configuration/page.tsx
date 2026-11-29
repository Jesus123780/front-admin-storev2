'use client'

import { useRouter } from 'next/navigation'
import {
  Column,
  Divider,
  getGlobalStyle,
  Icon,
  Row,
  Text
} from 'pkg-components'
import React from 'react'

import { useAccess } from '@/context/AccessContext'

interface SettingOption {
  title: string
  description: string
  icon: string
  path: string
  ownerOnly?: boolean
}

const options: SettingOption[] = [
  {
    title: 'Configuración general',
    description: 'Moneda, impuestos, pedidos, inventario, recibos y caja.',
    icon: 'IconConfig',
    path: '/configuration/general',
    ownerOnly: true
  },
  {
    title: 'Mi perfil',
    description: 'Tus preferencias personales: idioma, apariencia y avisos.',
    icon: 'IconUser',
    path: '/configuration/profile'
  },
  {
    title: 'Perfil del negocio',
    description: 'Administra los datos, el logo y la información de tu tienda.',
    icon: 'IconStore',
    path: '/merchant'
  },
  {
    title: 'Horarios',
    description: 'Define los horarios de atención de tu tienda.',
    icon: 'time',
    path: '/schedules'
  },
  {
    title: 'Roles y usuarios',
    description: 'Gestiona los usuarios y permisos del equipo.',
    icon: 'IconPlusUser',
    path: '/management'
  },
  {
    title: 'Notificaciones',
    description: 'Configura las notificaciones de nuevos pedidos y mensajes.',
    icon: 'IconNotification',
    path: '/configuration/notifications'
  }
]

const Configuration = () => {
  const router = useRouter()
  const { isOwner } = useAccess()
  const visibleOptions = options.filter(option => !option.ownerOnly || isOwner)

  return (
    <Column
      style={{
        maxWidth: getGlobalStyle('--width-max-desktop'),
        margin: '0 auto',
        padding: getGlobalStyle('--spacing-md')
      }}
    >
      <Text as='h2' size='3xl' weight='semibold'>
        Configuración
      </Text>
      <Text as='p' size='md'>
        Administra las preferencias y los datos de tu tienda.
      </Text>

      <Divider marginTop={getGlobalStyle('--spacing-xl')} />

      <Column style={{ gap: getGlobalStyle('--spacing-md') }}>
        {visibleOptions.map((option) => (
          <Row
            key={option.path}
            onClick={() => router.push(option.path)}
            style={{
              alignItems: 'center',
              cursor: 'pointer',
              gap: getGlobalStyle('--spacing-md'),
              padding: getGlobalStyle('--spacing-md'),
              border: `1px solid ${getGlobalStyle('--color-neutral-gray-light')}`,
              borderRadius: getGlobalStyle('--border-radius-sm')
            }}
          >
            <Icon
              icon={option.icon}
              size={28}
              color={getGlobalStyle('--color-icons-primary')}
            />
            <Column>
              <Text as='h3' size='lg' weight='semibold'>
                {option.title}
              </Text>
              <Text as='p' size='sm' color='gray-dark'>
                {option.description}
              </Text>
            </Column>
          </Row>
        ))}
      </Column>
    </Column>
  )
}

export default Configuration
