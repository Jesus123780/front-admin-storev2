import {
 type Browser, expect, type Page, type TestInfo 
} from '@playwright/test'

/** Signs in like a person: e-mail + password on /login/password. */
export const loginWithPassword = async (page: Page, email: string, password: string): Promise<void> => {
  await page.goto('/login/password')
  await page.locator('input[name="email"]').fill(email)
  await page.locator('input[name="password"]').fill(password)
  await page.getByRole('button', { name: 'Ingresar' }).click()
  await page.waitForURL(url => !url.pathname.startsWith('/login'), { timeout: 120_000 })
}

/**
 * Signs in ONCE through the UI and saves the session (cookies + storage) to
 * `file`, so every test of a flow can reuse it with `test.use({ storageState })`.
 * The backend rate-limits password logins (8 per e-mail / 15 min); logging in
 * on every test makes long flows fail with a silent 429 on the login screen.
 */
export const saveSignedInState = async (
  browser: Browser,
  testInfo: TestInfo,
  email: string,
  password: string,
  file: string
): Promise<void> => {
  // Explicit empty state: the flow's `test.use({ storageState })` file does not exist yet.
  const context = await browser.newContext({ baseURL: testInfo.project.use.baseURL, storageState: { cookies: [], origins: [] } })
  try {
    const page = await context.newPage()
    await loginWithPassword(page, email, password)
    await context.storageState({ path: file })
  } finally {
    await context.close()
  }
}

/** Opens the signed-in app (dashboard) with a saved session. */
export const openDashboard = async (page: Page): Promise<void> => {
  await page.goto('/dashboard')
  await expect(page).not.toHaveURL(/\/login/)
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
