'use client'

import { SettingsHub,type SettingsHubGroup } from 'pkg-components'
import React, { useMemo } from 'react'

import { SupportContact } from '@/components/SupportContact'
import { useAccess } from '@/context/AccessContext'

import styles from './page.module.css'

const Configuration = () => {
  const { isOwner, can, canAny } = useAccess()

  const groups = useMemo<SettingsHubGroup[]>(() => [
    {
      id: 'account',
      title: 'Tu cuenta',
      description: 'Solo te afecta a ti.',
      items: [
        {
          title: 'Mi perfil',
          description: 'Página de inicio, apariencia, sonidos y avisos personales.',
          icon: 'IconUser',
          href: '/configuration/profile'
        },
        ...(canAny(['orders', 'whatsapp'])
          ? [{
              title: 'Notificaciones',
              description: 'Activa los avisos de pedidos y mensajes en este dispositivo.',
              icon: 'IconNotification',
              href: '/configuration/notifications'
            }]
          : [])
      ]
    },
    {
      id: 'business',
      title: 'Negocio',
      description: 'Aplica a todo el comercio.',
      items: [
        ...(isOwner
          ? [{
              title: 'Configuración general',
              description: 'Moneda, impuestos, pedidos, inventario, recibos y caja.',
              icon: 'IconConfig',
              href: '/configuration/general',
              badge: 'Solo propietario'
            }, {
              title: 'Perfil fiscal',
              description: 'Régimen tributario, responsable de IVA y de impuesto al consumo, franquicia.',
              icon: 'IconSales',
              href: '/configuration/legal',
              badge: 'Solo propietario'
            }, {
              title: 'Facturación electrónica',
              description: 'Conexión con la DIAN: datos fiscales, numeración y activación.',
              icon: 'IconInvoice',
              href: '/configuration/electronic-invoicing',
              badge: 'Solo propietario'
            }, {
              title: 'Copias de seguridad',
              description: 'Última copia, segunda carpeta (USB o nube) y cómo recuperar tus datos.',
              icon: 'IconFolder',
              href: '/configuration/backups',
              badge: 'Solo propietario'
            }, {
              title: 'Plan y pagos',
              description: 'Tu prueba gratis, el plan activo y los precios.',
              icon: 'IconSales',
              href: '/plans',
              badge: 'Solo propietario'
            }]
          : []),
        ...(can('settings', 'update')
          ? [{
              title: 'Configuración inicial',
              description: 'Lista de pasos básicos: horarios, categorías, productos, mesas e impresora.',
              icon: 'IconListBullet',
              href: '/setup'
            }]
          : []),
        ...(can('settings')
          ? [{
              title: 'Perfil del negocio',
              description: 'Datos, logo e información pública de tu tienda.',
              icon: 'IconStore',
              href: '/configuration/business'
            }]
          : []),
        ...(can('settings')
          ? [{
              title: 'Impresoras',
              description: 'Impresoras de tickets de esta caja: estado, papel, prueba y asignación.',
              icon: 'IconPrint',
              href: '/configuration/printers'
            }]
          : []),
        ...(can('settings')
          ? [{
              title: 'Dispositivos',
              description: 'Vincula cajas, tablets y celulares de la red local, y decide si es obligatorio.',
              icon: 'IconQrCode',
              href: '/configuration/devices'
            }]
          : []),
        ...(can('settings')
          ? [{
              title: 'Recompensas',
              description: 'Consulta retos, experiencia y canjes de tu comercio.',
              icon: 'IconGoal',
              href: '/rewards'
            }]
          : []),
        ...(can('schedules')
          ? [{
              title: 'Horarios',
              description: 'Días y horas de atención de tu tienda.',
              icon: 'time',
              href: '/schedules'
            }]
          : [])
      ]
    },
    {
      id: 'team',
      title: 'Equipo',
      items: canAny(['roles', 'employees'])
        ? [{
            title: 'Roles y usuarios',
            description: 'Invita empleados y define qué puede hacer cada rol.',
            icon: 'IconPlusUser',
            href: '/management'
          }]
        : []
    }
  ], [can, canAny, isOwner])

  return (
    <>
      <SettingsHub
        description='Administra tus preferencias y los datos de tu tienda.'
        groups={groups}
      />
      <div className={styles.support}><SupportContact topic='la aplicación' /></div>
    </>
  )
}

export default Configuration
