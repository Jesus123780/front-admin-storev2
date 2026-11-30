import { expect, test } from '@playwright/test'

import { login } from './support/api'
import { createPaidSale } from './support/sale'
import { readSeed } from './support/seed'
import { loginWithPassword } from './support/ui'

/**
 * Enviar la factura por WhatsApp, de punta a punta en el stack aislado:
 * navegador → front → GraphQL (sendSaleReceiptWhatsapp) → backend real
 * (venta, totales, sesión de WhatsApp, políticas) → gateway HTTP → microservicio
 * de WhatsApp falso (e2e/flows/support/fake-whatsapp.js), que registra el mensaje.
 * Igual que la invitación de empleados: se vincula "Mi WhatsApp" y se envía desde ahí.
 */
const seed = readSeed()
const whatsappUrl = process.env.E2E_WHATSAPP_URL ?? 'http://localhost:4300'
const PRICE = 9500
const CUSTOMER_INPUT = '3001234567'
const CUSTOMER_PHONE = '573001234567'

interface SentMessage { sessionId: string, phone: string, message: string }

const sentMessages = async (): Promise<SentMessage[]> => (await fetch(`${whatsappUrl}/__messages`)).json() as Promise<SentMessage[]>

let saleCode = ''

test.describe.serial('Factura por WhatsApp', () => {
  test.beforeAll(async () => {
    const token = await login(seed.ownerA.email)
    saleCode = await createPaidSale(token, seed.ownerA.store, {
      run: seed.run,
      tag: 'WA',
      price: PRICE,
      quantity: 2,
      productName: `Empanada ${seed.run}`
    })
    await fetch(`${whatsappUrl}/__messages`, { method: 'DELETE' })
  })

  test('desde el detalle del pedido: vincula Mi WhatsApp y el cliente recibe la factura con sus datos reales', async ({ page }) => {
    await loginWithPassword(page, seed.ownerA.email, seed.password)
    await page.goto(`/orders?sale=${saleCode}`)

    await page.getByRole('button', { name: 'Enviar factura por WhatsApp' }).click()
    const form = page.getByRole('form', { name: 'Enviar factura por WhatsApp' })
    await expect(form).toContainText(`#${saleCode}`)

    await form.getByLabel('WhatsApp del cliente').fill(CUSTOMER_INPUT)

    // Sin sesión vinculada: se vincula "Mi WhatsApp" (el microservicio falso la deja lista).
    const senders = form.getByRole('group', { name: 'Remitente de WhatsApp' })
    await senders.getByRole('button', { name: 'Vincular' }).first().click()
    await expect(senders.getByRole('button', { name: /Mi WhatsApp/ })).toHaveAttribute('aria-pressed', 'true', { timeout: 30_000 })

    await form.getByRole('button', { name: 'Enviar factura por WhatsApp' }).click()
    await expect(form.getByRole('status')).toContainText('Factura enviada')
    await expect(form.getByRole('status')).toContainText(`+${CUSTOMER_PHONE}`)

    // Lo que recibió "WhatsApp": un único mensaje al cliente con la factura de esta venta.
    await expect.poll(async () => (await sentMessages()).length).toBe(1)
    const [sent] = await sentMessages()
    expect(sent.phone).toBe(CUSTOMER_PHONE)
    expect(sent.message).toContain(seed.ownerA.storeName)
    expect(sent.message).toContain(`*Factura de venta #${saleCode}*`)
    expect(sent.message).toMatch(new RegExp(`2 × Empanada ${seed.run} — \\$ ?19\\.000`))
    expect(sent.message).toMatch(/\*Total: \$ ?19\.000\*/)
  })

  test('un número inválido no llega a WhatsApp', async ({ page }) => {
    await fetch(`${whatsappUrl}/__messages`, { method: 'DELETE' })
    await loginWithPassword(page, seed.ownerA.email, seed.password)
    await page.goto(`/orders?sale=${saleCode}`)
    await page.getByRole('button', { name: 'Enviar factura por WhatsApp' }).click()
    const form = page.getByRole('form', { name: 'Enviar factura por WhatsApp' })
    await form.getByLabel('WhatsApp del cliente').fill('123')
    await form.getByRole('button', { name: 'Enviar factura por WhatsApp' }).click()
    // PhoneInput muestra además su propia validación; aquí se comprueba la del envío.
    await expect(form.getByText('Ingresa un número de WhatsApp válido.')).toBeVisible()
    expect(await sentMessages()).toHaveLength(0)
  })
})
