// Respuesta de una consulta antigua sin tipos generados: se lee campo a campo con valores por defecto.
type LegacySale = any // eslint-disable-line @typescript-eslint/no-explicit-any

export const dataToPrintProduct = (sale: LegacySale) => {
  return sale?.getStoreOrders?.length ? sale?.getStoreOrders?.map((sale: LegacySale) => {
    const product = {
      ...sale?.getAllShoppingCard?.productFood,
      ProQuantity: sale?.getAllShoppingCard?.cantProducts || 0,
      unitPrice: sale?.getAllShoppingCard?.productFood?.ProPrice || 0
    }
    return {
      ...product,
      dataExtra: sale?.getAllShoppingCard?.ExtProductFoodsAll || [],
      dataOptional: !!sale?.getAllShoppingCard?.salesExtProductFoodOptional?.length && sale?.getAllShoppingCard?.salesExtProductFoodOptional?.map((extraOptional: LegacySale) => {
        return {
          ...extraOptional,
          ExtProductFoodsSubOptionalAll: extraOptional?.saleExtProductFoodsSubOptionalAll?.length ? extraOptional?.saleExtProductFoodsSubOptionalAll?.map((subExtra: LegacySale) => {
            return {
              OptionalSubProName: subExtra?.OptionalSubProName || ''
            }
          }) : []
        }
      }) || []
    }
  }) : []
}
