import { OriginReport } from '@/container/product/origins/OriginReport'
import { InventoryValuationView } from '@/container/purchases/valuation'

/** /purchases/valuation: inventario inicial valorado, estado de costo por producto y existencias por origen. */
const InventoryValuationPage = () => (
  <>
    <InventoryValuationView />
    <OriginReport />
  </>
)

export default InventoryValuationPage
