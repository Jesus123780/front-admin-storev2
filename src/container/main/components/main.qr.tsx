'use client'

import {
  CopyToClipboard,
  Icon,
  ImageQRCode,
  Text
} from 'pkg-components'
import React from 'react'

import { useShareOrigin } from '@/utils/network/shareOrigin'

import styles from '../styles.module.css'

/**
 * Address to open this POS from another device of the local network: the address with a
 * copy action and the QR, always visible to scan it directly.
 */
export const QrCode = () => {
  // The desktop app serves the LAN on its own port, not on the one of this window: only it knows the address.
  const { origin, status } = useShareOrigin()

  if (status === 'unavailable' || status === 'failed') {
    return (
      <div className={styles.qrWidget}>
        <span aria-hidden='true' className={styles.qrIcon}><Icon icon='IconQrCode' size={20} /></span>
        <Text as='p' className={styles.qrText} size='sm'>
          {status === 'failed' ? 'No pudimos consultar la dirección de red. Recarga la página.' : 'Acceso desde otros dispositivos desactivado o sin red local'}
        </Text>
      </div>
    )
  }

  const url = status === 'ready' && origin !== null ? origin : ''
  return (
    <div className={styles.qrWidget}>
      <div className={styles.qrHead}>
        <span aria-hidden='true' className={styles.qrIcon}><Icon icon='IconQrCode' size={20} /></span>
        <div className={styles.qrCopy}>
          <Text as='p' className={styles.qrText} size='sm'>Abre el POS desde otro equipo de tu red</Text>
        </div>
      </div>
      {url !== '' && (
        <div className={styles.qrActions}>
          <span className={styles.qrUrl}>
            <CopyToClipboard compact label='Copiar enlace' text={url} />
          </span>
        </div>
      )}
      {url !== '' && (
        <div className={styles.qrImage}>
          <ImageQRCode size={176} value={url} />
        </div>
      )}
    </div>
  )
}
