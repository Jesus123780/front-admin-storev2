import { print } from 'graphql'

import { INVENTORY_PRODUCT_FIELDS } from './inventory.queries'

it('el listado y Existencias piden la unidad de medida que pintan junto al precio', () => {
  expect(print(INVENTORY_PRODUCT_FIELDS)).toMatch(/\bmeasureUnit\b/)
})
