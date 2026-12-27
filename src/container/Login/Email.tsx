import { useMutation } from '@apollo/client'
import { useRouter } from 'next/navigation'
import {
  fetchJson,
  useFormTools,
  useManageQueryParams
} from 'npm-pkg-hook'
import {
  BColor,
  Button,
  Column,
  EColor,
  IconArrowLeft,
  InputHooks,
  InputOTPHook,
  Loading,
  PLColor,
  RippleButton,
  ROUTES,
  Text,
  validateEmail
} from 'pkg-components'
import React, {
  useContext,
  useEffect,
  useState
} from 'react'

import { clearSetupRedirectFlags } from '@/container/setup/steps'
import { decodeToken } from '@/utils'

import { getDeviceId } from '../../../apollo/getDeviceId'
import styles from '../invitation/styles.module.css'
import { Context } from './../../context/Context'
import { EMAIL_SESSION } from './queries'

interface EmailRequest {
  email: string
  otp: string
  deviceid: Awaited<ReturnType<typeof getDeviceId>>
}

export const Email = () => {
  const [handleChange,,, {
    dataForm,
    errorForm,
    setForcedError
  }] = useFormTools()
  const [otp, setOTP] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [step, setStep] = useState(0)
  const router = useRouter()
  const [registerEmailLogin] = useMutation(EMAIL_SESSION)
  const { handleQuery } = useManageQueryParams()

  const { sendNotification } = useContext(Context)
  const reportError = (description: string) => {
    setMessage(description)
    sendNotification({ title: 'Acceso por correo', description, backgroundColor: 'error' })
  }

  const handleForm = async (e: React.FormEvent, show: number) => {
    e.preventDefault()
    if (loading) {return}
    if (show === 0 && !isEmailValid(dataForm?.email)) {
      reportError('Ingresa un correo electrónico válido.')
      return
    }
    if (show === 1 && otp.length !== 6) {
      reportError('Ingresa los seis dígitos del código.')
      return
    }
    setLoading(true)
    try {
      const body = { email: dataForm.email, otp, deviceid: await getDeviceId() }
      if (show === 0) {
        const result = await registerEmailLoginMutation(body)
        if (!result?.success) {
          reportError('No pudimos enviar el código. Revisa tu correo e inténtalo de nuevo.')
          return
        }
        sendNotification({ title: 'Código enviado', description: 'Revisa tu correo e ingresa los seis dígitos.', backgroundColor: 'success' })
        handleQuery('otp', 'true')
        setStep(1)
      } else {
        await handleOTPLogin(body)
      }
    } catch {
      reportError('No pudimos procesar la solicitud. Inténtalo de nuevo.')
    } finally {
      setLoading(false)
    }
  }

  const handleOTPLogin = async (body: EmailRequest) => {
    try {
      const requestLogin = await fetchJson(
        `${process.env.URL_BACK_SERVER}/api/auth/loginConfirm`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          credentials: 'include'
        }
      )
      if (!requestLogin?.token) {throw new Error('Invalid response')}

      const { storeUserId, token } = requestLogin
      const { idStore, id } = storeUserId || {}
      const decode = decodeToken(token)
      localStorage.setItem('userlogin', JSON.stringify(decode))

      try { clearSetupRedirectFlags(window.sessionStorage) } catch { /* storage unavailable */ }
      sendNotification({ title: 'Sesión iniciada', description: 'Tu correo se verificó correctamente.', backgroundColor: 'success' })
      if (storeUserId) {
        localStorage.setItem('restaurant', idStore)
        localStorage.setItem('usuario', id)
        localStorage.setItem('session', token)
        if (idStore) {router.push('/dashboard')}
      } else {
        router.push('/restaurante')
      }
    } catch {
      reportError('No se pudo confirmar el código. Revísalo e inténtalo de nuevo.')
    }
  }

  const isEmailValid = (email: string) => {
    return email?.length > 0 && validateEmail(email)
  }

  const registerEmailLoginMutation = async (body: EmailRequest) => {
    const response = await registerEmailLogin({
      variables: {
        input: {
          uEmail: body.email,
          deviceid: body.deviceid,
          userAgent: window.navigator.userAgent
        }
      }
    })
    return response?.data?.registerEmailLogin
  }


  const firstStep = step === 1
  useEffect(() => {
    if (step === 0) {
      handleQuery('otp', '')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <main className={styles.page}>
      {loading && <Loading />}
      <section className={styles.card}>
      <Column as='form'
        onSubmit={(e: React.FormEvent) => {
          return handleForm(e, step)
        }
        }
      >
        <Button aria-label='Volver' type='button' width='fit-content'
          onClick={() => {
            if (firstStep) {
              handleQuery('otp', '')
              return setStep(0)
            }
            if (step === 0) {
              return router.push(ROUTES.login)
            }
            return router.back()
          }}
        >
          <IconArrowLeft color={`${PLColor}`} size='25px' />
        </Button>
        <Text as='h1' size='2xl'>
          {firstStep ?
            'Ingrese el código de 6 dígitos que enviamos' :
            'Informa tu correo para continuar'
          }
        </Text>
        {message && <p className={styles.error} role='alert'>{message}</p>}
        {firstStep ?
          <>
            <Text color={BColor} size='19px'>{dataForm?.email}</Text>
            <InputOTPHook
              autoFocus
              className='otpContainer'
              inputClassName='otpInput'
              isNumberInput
              length={6}
              onChangeOTP={(otp: string) => {
                setMessage('')
                setOTP(otp)
              }}
            />

          </>
          :
          <InputHooks
            email
            error={errorForm?.email}
            name='email'
            onChange={(event, hasError) => {
              setMessage('')
              handleChange(event as React.ChangeEvent<HTMLInputElement>, hasError)
            }}
            required
            title='Informa tu correo.'
            value={dataForm?.email}
            width='100%'
          />
        }
        <RippleButton
          bgColor={EColor}
          disabled={step === 1 && !otp.length}
          margin='20px auto'
          onClick={() => {
            if (!dataForm?.email?.length) {
              return setForcedError({ ...errorForm, email: true })
            }
            return null
          }}
          type='submit'
          widthButton='100%'
        >
          {firstStep ? 'Ingresar' : 'Enviar'}
        </RippleButton>
      </Column>
      </section>
    </main>
  )
}
