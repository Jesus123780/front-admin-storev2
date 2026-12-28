'use client'

import { gql, useMutation } from '@apollo/client'
import {
  AlertInfo,
  AwesomeModal,
  Button,
  PhoneInput,
  Text
} from 'pkg-components'
import {
  type FormEvent, useContext, useEffect, useId, useState
} from 'react'
import { createPortal } from 'react-dom'

import { Context } from '../../../context/Context'
import { noticeLink } from '../../../utils/routes/noticeLinks'
import { type SenderScope, WhatsappSenderPicker } from '../../management/components/employees/WhatsappSenderPicker'
import { useModalLayer } from '../create/modalLayers'
import styles from './styles.module.css'

export const SEND_SALE_RECEIPT_WHATSAPP = gql`
  mutation sendSaleReceiptWhatsapp($saleId: ID!, $phone: String!, $sender: InvitationSender!) {
    sendSaleReceiptWhatsapp(saleId: $saleId, phone: $phone, sender: $sender) {
      success
      status
      message
      phone
    }
  }
`

interface SendResult {
  success: boolean
  status: string
  message: string
  phone: string | null
}

export interface SendReceiptWhatsappProps {
  /** Referencia de la venta (pCodeRef), p. ej. T-62356837. */
  saleCode: string
  /** Teléfono del cliente para precargar (opcional). */
  defaultPhone?: string | null
  clientName?: string | null
  onSent?: (result: SendResult) => void
}

/**
 * Envía el comprobante de una venta por WhatsApp, con el mismo flujo que la
 * invitación de empleados: número con indicativo + remitente ("Mi WhatsApp" o
 * "WhatsApp del comercio"). El backend arma el texto con los datos reales de
 * la venta y re-verifica permiso y conexión del remitente.
 */
export const SendReceiptWhatsapp = ({ saleCode, defaultPhone, clientName, onSent }: SendReceiptWhatsappProps) => {
  const [phone, setPhone] = useState(defaultPhone ?? '')
  const [phoneValid, setPhoneValid] = useState(Boolean(defaultPhone))
  const [sender, setSender] = useState<SenderScope | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<SendResult | null>(null)
  const phoneId = useId()
  const [send, { loading }] = useMutation<{ sendSaleReceiptWhatsapp: SendResult }>(SEND_SALE_RECEIPT_WHATSAPP)
  const { sendNotification } = useContext(Context)

  const fail = (message: string): void => {
    setError(message)
    sendNotification({ title: 'Comprobante por WhatsApp', description: message, backgroundColor: 'error' })
  }

  useEffect(() => {
    setPhone(defaultPhone ?? '')
    setPhoneValid(Boolean(defaultPhone))
    setResult(null)
    setError(null)
  }, [saleCode, defaultPhone])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setResult(null)
    if (!phone || !phoneValid) {
      setError('Ingresa un número de WhatsApp válido.')
      return
    }
    if (!sender) {
      setError('Selecciona un WhatsApp conectado.')
      return
    }
    try {
      const response = await send({ variables: { saleId: saleCode, phone, sender } })
      const data = response.data?.sendSaleReceiptWhatsapp ?? null
      if (!data) {
        fail('No fue posible enviar el comprobante.')
        return
      }
      setResult(data)
      sendNotification({
        title: data.success ? 'Comprobante enviado' : 'No se envió el comprobante',
        description: data.message || (data.success ? `Comprobante #${saleCode} enviado por WhatsApp.` : 'Inténtalo de nuevo.'),
        link: data.success ? null : noticeLink.whatsapp,
        backgroundColor: data.success ? 'success' : 'error'
      })
      if (data.success) {onSent?.(data)}
    } catch (cause) {
      fail(cause instanceof Error ? cause.message : 'No fue posible enviar el comprobante.')
    }
  }

  return (
    <form aria-label='Enviar comprobante por WhatsApp' className={styles.form} noValidate onSubmit={event => { void submit(event) }}>
      <div className={styles.summary}>
        <span className={styles.summary_label}>Comprobante</span>
        <strong className={styles.summary_code}>#{saleCode}</strong>
        {clientName && <span className={styles.summary_client}>{clientName}</span>}
      </div>

      <div className={styles.field}>
        <label className={styles.label} htmlFor={phoneId}>WhatsApp del cliente</label>
        <PhoneInput
          allowCountrySelection
          autoComplete='tel'
          defaultCountry='CO'
          id={phoneId}
          name='phone'
          outputFormat='international'
          preferredCountries={['CO', 'MX', 'PE', 'EC', 'VE', 'US']}
          required
          showSearch
          value={phone}
          onChangeDetails={details => {
            setPhoneValid(details.isValid)
            setPhone(details.internationalNumber)
          }}
        />
      </div>

      <div className={styles.field}>
        <span className={styles.label}>Enviar desde</span>
        <WhatsappSenderPicker
          disabled={loading}
          unavailableMessage='El servicio de WhatsApp no está disponible en este momento. Descarga el PDF o imprime el comprobante, o inténtalo más tarde.'
          value={sender}
          onChange={setSender}
        />
      </div>

      {error && <AlertInfo message={error} type='error' />}
      {result && (
        <div className={result.success ? styles.result_ok : styles.result_error} role='status'>
          <Text customSize='0.875rem' weight={600}>{result.success ? 'Comprobante enviado' : 'No se envió el comprobante'}</Text>
          <Text customSize='0.8125rem'>{result.message}</Text>
        </div>
      )}

      <Button disabled={loading} loading={loading} primary type='submit' width='100%'>
        {result?.success ? 'Enviar de nuevo' : 'Enviar comprobante por WhatsApp'}
      </Button>
    </form>
  )
}

export const SendReceiptWhatsappModal = ({
  show,
  onClose,
  ...props
}: SendReceiptWhatsappProps & { show: boolean, onClose: () => void }) => {
  // Capa LIFO: queda sobre la pantalla de venta generada u otros modales abiertos.
  const zIndex = useModalLayer(show)
  // El portal solo existe en el navegador: hasta montar no se renderiza nada (SSR).
  const [mounted, setMounted] = useState(false)
  useEffect(() => { setMounted(true) }, [])
  if (!mounted) {return null}

  // Se monta en <body>: dentro del detalle de la orden quedaba limitado a esa caja (un ancestro
  // con `transform` u `overflow` pasa a ser el marco de un elemento `position: fixed`), así que
  // ni el fondo cubría la pantalla ni el modal quedaba centrado en la ventana.
  return createPortal(
  <AwesomeModal
    customHeight='min-content'
    footer={false}
    header
    padding='var(--spacing-2xl)'
    show={show}
    size={styles.modal}
    title='Enviar comprobante por WhatsApp'
    zIndex={zIndex}
    onCancel={onClose}
    onHide={onClose}
  >
    {show && <SendReceiptWhatsapp {...props} />}
  </AwesomeModal>,
  document.body
  )
}
