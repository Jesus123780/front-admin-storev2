import packageJson from '../../../package.json'
import { BRAND_NAME } from './index'

it('la app de escritorio se empaqueta con el mismo nombre que ven los usuarios', () => {
  expect(packageJson.build.productName).toBe(BRAND_NAME)
})
