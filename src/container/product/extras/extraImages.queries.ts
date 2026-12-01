import { gql } from '@apollo/client'

/**
 * Images of a product's complements. Used with `fetchPolicy: 'no-cache'`:
 * `ExtProductFoodsAll` objects are not normalized, so sharing the cache entry
 * with the extras form/POS queries would overwrite their fields.
 */
export const EXTRA_IMAGES = gql`
  query ExtraProductImages($pId: ID) {
    ExtProductFoodsAll(pId: $pId) {
      exPid
      extraImage
    }
  }
`

export interface ExtraImagesData {
  ExtProductFoodsAll: Array<{ exPid: string, extraImage: string | null }> | null
}
