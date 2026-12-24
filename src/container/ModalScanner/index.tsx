import dynamic from 'next/dynamic'
import { AwesomeModal } from 'pkg-components'
import React, { useEffect, useState } from 'react'

import { useModalLayer } from '../orders/create/modalLayers'
import styles from './scannerModal.module.css'

const BarcodeScanner = dynamic(
  () => import('pkg-components/stories/organisms/BarcodeScanner').then(module => module.BarcodeScanner)
)

interface ModalScannerProps {
    show?: boolean | string | number
    onHide?: () => void
    /** Called with each scanned barcode so the parent can add the product. */
    onScan?: (code: string) => void
    /** Allow the same code to be scanned repeatedly (useful in a POS). */
    continuous?: boolean
    /** Current sound preference (controlled by the parent via useScanFeedback). */
    soundEnabled?: boolean
    /** Toggles the scan sound preference. */
    onToggleSound?: () => void
    /** Scanner mode: 'barcode' (default) or 'qr'. */
    mode?: 'barcode' | 'qr'
    /** Resultado de la última lectura (producto y cantidad); se muestra sobre el visor con la cámara encendida. */
    result?: React.ReactNode
}

export const ModalScanner = ({
    show = false,
    onHide = () => { },
    onScan,
    continuous = true,
    soundEnabled = true,
    onToggleSound,
    mode = 'barcode',
    result
}: ModalScannerProps) => {
    const title = mode === 'qr'
        ? 'Escanear QR'
        : 'Escanear producto'
    // Se abre también desde la ventana de venta: con una capa fija quedaba detrás.
    const zIndex = useModalLayer(Boolean(show))
    // Por http en la red local el navegador no entrega la cámara en vivo. Si este equipo
    // tiene levantada la dirección segura (https), se ofrece continuar allí: mismo host,
    // misma sesión. Si no la hay, el escáner ofrece tomar una foto del código.
    const [secureUrl, setSecureUrl] = useState<string | null>(null)
    useEffect(() => {
        if (!show || typeof window === 'undefined' || window.isSecureContext) { return }
        let active = true
        fetch('/api/runtime/secure-origin', { cache: 'no-store', credentials: 'same-origin' })
            .then(async response => (response.ok ? await response.json() as { origin?: unknown } : null))
            .then((body) => {
                const origin = typeof body?.origin === 'string' && /^https:\/\//.test(body.origin) ? body.origin : null
                if (active && origin) { setSecureUrl(`${origin}${window.location.pathname}${window.location.search}`) }
            })
            .catch(() => { /* sin dirección segura: queda la foto y la entrada manual */ })
        return () => { active = false }
    }, [show])
    return (
        <AwesomeModal
            btnCancel={true}
            btnConfirm={false}
            footer={false}
            header={true}
            size={styles.modal}
            customHeight='auto'
            sizeIconClose={18}
            headerContent={onToggleSound && (
                <button type='button' className={styles.sound} aria-pressed={soundEnabled} onClick={onToggleSound}
                    title={soundEnabled ? 'Desactivar sonido de escaneo' : 'Activar sonido de escaneo'}>
                    Sonido <span aria-hidden='true' />
                </button>
            )}
            onCancel={() => {
                return false
            }}
            onHide={onHide}
            padding={0}
            question={false}
            show={Boolean(show)}
            title={title}
            zIndex={zIndex}
        >
            {Boolean(show) && (
                    <BarcodeScanner
                        continuous={continuous}
                        onScan={onScan}
                        mode={mode}
                        onOpenSecure={secureUrl ? () => { window.location.assign(secureUrl) } : undefined}
                        result={result}
                    />
            )}
        </AwesomeModal>
    )
}
