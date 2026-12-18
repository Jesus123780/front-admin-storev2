import {
 expect, type Locator, type Page, test 
} from '@playwright/test'

import { gql, login } from './support/api'
import { readSeed } from './support/seed'
import { loginWithPassword, storeSwitcher } from './support/ui'

/** Capturas en CAPTURE_DIR si se define (entrega del antes/después); si no, en la carpeta del test. */
const shot = (name: string): string => `${process.env.CAPTURE_DIR ?? test.info().outputPath()}/${name}.png`

interface Party {
  kind: string
  docType: string
  docNumber: string
  dv: string | null
  name: string
  municipalityCode: string | null
  paymentTermDays: number
  isCustomer: boolean
  currentProfile: { vatResponsible: boolean, invoicingObligation: boolean } | null
}

const section = (dialog: Locator, title: string): Locator => dialog.getByRole('button', { name: new RegExp(title) })

const openNew = async (page: Page): Promise<Locator> => {
  await page.getByRole('button', { name: 'Nuevo proveedor' }).click()
  const dialog = page.getByRole('dialog', { name: 'Nuevo proveedor' })
  await expect(dialog.getByText('Identificación')).toBeVisible()
  return dialog
}

test('registra, valida y edita proveedores con el formulario por secciones', async ({ page }) => {
  test.setTimeout(240_000)
  const seed = readSeed()
  const owner = seed.ownerA
  const token = await login(owner.email)
  const find = async (search: string): Promise<Party | undefined> => (await gql<{ thirdParties: { items: Party[] } }>(
    'query($s:String){ thirdParties(search:$s, role:"SUPPLIER"){ items { kind docType docNumber dv name municipalityCode paymentTermDays isCustomer currentProfile { vatResponsible invoicingObligation } } } }',
    { s: search }, token, owner.store)).thirdParties.items[0]
  const nit = `9${String(seed.run).replace(/\D/g, '').slice(-7).padStart(7, '1')}5`
  const company = `Huerta del Valle ${seed.run}`

  // Errores de consola y respuestas 400 durante el uso del formulario.
  const consoleErrors: string[] = []
  // Ajeno al formulario: validateFreeSubscription responde 400 periódicamente en este entorno (preexistente);
  // su "Failed to load resource" se registra por la respuesta.
  const IGNORED_OPERATION = 'validateFreeSubscription'
  page.on('console', message => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) {consoleErrors.push(message.text().slice(0, 300))}
  })
  page.on('pageerror', error => consoleErrors.push(`pageerror: ${error.message.slice(0, 300)}`))
  page.on('response', response => {
    if (response.status() === 400 && !(response.request().postData() ?? '').includes(IGNORED_OPERATION)) {consoleErrors.push(`400 ${response.url()} ${(response.request().postData() ?? '').slice(0, 160)}`)}
  })
  await loginWithPassword(page, owner.email, seed.password)
  await expect(storeSwitcher.trigger(page)).toBeVisible()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/suppliers')

  // Registro rápido: solo identificación visible; el resto contraído con su resumen.
  // Los errores de arranque (login, dashboard) son ajenos al formulario: se mide desde aquí.
  consoleErrors.length = 0
  let dialog = await openNew(page)
  await expect(section(dialog, 'Contacto y ubicación')).toHaveAttribute('aria-expanded', 'false')
  await expect(section(dialog, 'Condiciones comerciales')).toContainText('Contado')
  await page.waitForTimeout(700)
  await page.screenshot({ path: shot('despues-escritorio') })

  // Validación en línea: sin datos no envía y enfoca el documento.
  await dialog.getByRole('button', { name: 'Guardar proveedor' }).click()
  await expect(dialog.getByText('Escribe el número de documento.')).toBeVisible()
  await expect(dialog.getByLabel(/^NIT sin dígito/)).toBeFocused()

  // Enter avanza al siguiente campo.
  await dialog.getByLabel(/^NIT sin dígito/).fill(nit)
  await dialog.getByLabel(/^NIT sin dígito/).press('Enter')
  await expect(dialog.getByLabel(/^Razón social/)).toBeFocused()
  await dialog.getByLabel(/^Razón social/).fill(company)
  await expect(dialog.getByRole('textbox', { name: 'DV' })).toHaveValue(/^\d$/)

  // Municipio por nombre → DIVIPOLA.
  await section(dialog, 'Contacto y ubicación').click()
  await dialog.getByLabel('Teléfono').fill('606 333 4455')
  const municipality = dialog.getByRole('combobox', { name: 'Municipio' })
  await municipality.focus()
  await page.keyboard.type('Pereira', { delay: 30 })
  await page.getByRole('option', { name: /Pereira/ }).first().click()
  await expect(section(dialog, 'Contacto y ubicación')).toContainText('2 datos · Pereira')

  await section(dialog, 'Condiciones comerciales').click()
  await dialog.getByRole('radio', { name: '30 días' }).click()
  await section(dialog, 'Responsabilidades del RUT').click()
  await dialog.getByText('Responsable de IVA', { exact: true }).click()
  await dialog.getByText('Obligado a facturar', { exact: true }).click()
  await expect(section(dialog, 'Responsabilidades del RUT')).toContainText('2 marcadas')
  await page.waitForTimeout(400)
  await page.screenshot({ path: shot('despues-secciones-abiertas'), fullPage: false })
  await dialog.getByRole('button', { name: 'Qué significa: Autorretenedor' }).hover()
  await page.waitForTimeout(400)
  await page.screenshot({ path: shot('despues-ayuda-rut') })

  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(500)
  await page.screenshot({ path: shot('despues-movil') })
  await page.setViewportSize({ width: 1440, height: 900 })

  await dialog.getByRole('button', { name: 'Guardar proveedor' }).click()
  await expect(page.getByRole('status').getByText('Proveedor registrado')).toBeVisible()
  await page.waitForTimeout(450)
  await page.screenshot({ path: shot('despues-confirmacion') })
  await expect(dialog).toBeHidden()
  await expect.poll(() => find(nit)).toEqual(expect.objectContaining({
    kind: 'JURIDICA', docType: 'NIT', docNumber: nit, name: company, municipalityCode: '66001', paymentTermDays: 30, isCustomer: false,
    currentProfile: expect.objectContaining({ vatResponsible: true, invoicingObligation: true })
  }))
  expect((await find(nit))?.dv).toMatch(/^\d$/)

  // Documento duplicado: el error queda en el número y explica cómo resolverlo.
  dialog = await openNew(page)
  await dialog.getByLabel(/^NIT sin dígito/).fill(nit)
  await dialog.getByLabel(/^Razón social/).fill('Otro nombre')
  await dialog.getByRole('button', { name: 'Guardar proveedor' }).click()
  await expect(dialog.getByText(/Ya tienes un tercero con este documento/)).toBeVisible()
  await expect(dialog.getByLabel(/^NIT sin dígito/)).toBeFocused()
  await page.screenshot({ path: shot('despues-duplicado') })
  await dialog.getByRole('button', { name: 'Cancelar' }).click()
  await expect(dialog).toBeHidden()

  // Persona natural que también es cliente.
  const cedula = `10${String(seed.run).replace(/\D/g, '').slice(-6).padStart(6, '3')}`
  const person = `Ana Gómez ${seed.run}`
  dialog = await openNew(page)
  await dialog.getByRole('radio', { name: 'Natural' }).click()
  await expect(dialog.getByLabel(/^Nombre completo/)).toBeVisible()
  await dialog.getByLabel(/^Número de documento/).fill(cedula)
  await dialog.getByLabel(/^Nombre completo/).fill(person)
  await dialog.getByText('También es cliente').click()
  await page.screenshot({ path: shot('despues-natural') })
  await dialog.getByRole('button', { name: 'Guardar proveedor' }).click()
  await expect(dialog).toBeHidden()
  await expect.poll(() => find(cedula)).toEqual(expect.objectContaining({ kind: 'NATURAL', docType: 'CC', isCustomer: true, dv: null }))

  // Edición: conserva los datos, resuelve el municipio guardado y guarda el cambio de plazo.
  await page.getByRole('button', { name: `Editar ${company}` }).click()
  const edit = page.getByRole('dialog', { name: 'Editar proveedor' })
  await expect(section(edit, 'Contacto y ubicación')).toHaveAttribute('aria-expanded', 'true')
  await expect(section(edit, 'Contacto y ubicación')).toContainText('Pereira')
  await expect(edit.getByLabel('Teléfono')).toHaveValue('606 333 4455')
  await edit.getByRole('radio', { name: 'Personalizado' }).click()
  await edit.getByLabel('Plazo en días').fill('90')
  await page.waitForTimeout(400)
  await page.screenshot({ path: shot('despues-edicion') })
  await edit.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(edit).toBeHidden()
  await expect.poll(async () => (await find(nit))?.paymentTermDays).toBe(90)
  expect((await find(nit))?.municipalityCode).toBe('66001')

  // Navegación con teclado del tipo de persona.
  dialog = await openNew(page)
  await dialog.getByRole('radio', { name: 'Jurídica' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(dialog.getByRole('radio', { name: 'Natural' })).toBeFocused()
  await expect(dialog.getByRole('radio', { name: 'Natural' })).toHaveAttribute('aria-checked', 'true')

  // Resoluciones intermedias.
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.waitForTimeout(400)
  await page.screenshot({ path: shot('despues-1024') })
  expect(consoleErrors).toEqual([])
})
