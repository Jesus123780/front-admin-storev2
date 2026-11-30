import { expect, type Page } from '@playwright/test'

/** Signs in like a person: e-mail + password on /login/password. */
export const loginWithPassword = async (page: Page, email: string, password: string): Promise<void> => {
  await page.goto('/login/password')
  await page.locator('input[name="email"]').fill(email)
  await page.locator('input[name="password"]').fill(password)
  await page.getByRole('button', { name: 'Ingresar' }).click()
  await page.waitForURL(url => !url.pathname.startsWith('/login'), { timeout: 120_000 })
}

/** The "Comercio" selector in the layout (an accessible listbox). */
export const storeSwitcher = {
  trigger: (page: Page) => page.locator('button[aria-haspopup="listbox"]').filter({ has: page.locator('#store-switcher-value') }),
  current: (page: Page) => page.locator('#store-switcher-value'),
  open: async (page: Page) => {
    await storeSwitcher.trigger(page).click()
    await expect(page.getByRole('listbox')).toBeVisible()
  },
  group: (page: Page, name: string) => page.getByRole('group', { name }),
  option: (page: Page, text: string | RegExp) => page.getByRole('option', { name: text })
}

export const expectSignedIn = async (page: Page): Promise<void> => {
  await expect(page).not.toHaveURL(/\/login/)
}
