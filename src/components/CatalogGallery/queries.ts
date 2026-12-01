import { gql } from '@apollo/client'

export type CatalogImageEntity = 'PRODUCT' | 'EXTRA' | 'CATEGORY'

export interface CatalogImage {
  imageId: string
  fileName: string
  position: number
  isCover: boolean
}

export interface CatalogImagesResponse {
  success: boolean
  message: string
  data: CatalogImage[]
  errors: string[]
  /** addCatalogImages: id created for each uploaded file, in order (null if it failed). Empty elsewhere. */
  createdImageIds: Array<string | null>
}

const IMAGE_FIELDS = 'imageId fileName position isCover'
const RESPONSE_FIELDS = `success message errors data { ${IMAGE_FIELDS} }`

export const CATALOG_IMAGES = gql`
  query CatalogImages($entityType: CatalogImageEntity!, $entityId: ID!) {
    catalogImages(entityType: $entityType, entityId: $entityId) { ${IMAGE_FIELDS} }
  }
`

export const ADD_CATALOG_IMAGES = gql`
  mutation AddCatalogImages($entityType: CatalogImageEntity!, $entityId: ID!, $images: [Upload!]!) {
    addCatalogImages(entityType: $entityType, entityId: $entityId, images: $images) { ${RESPONSE_FIELDS} createdImageIds }
  }
`

export const REMOVE_CATALOG_IMAGE = gql`
  mutation RemoveCatalogImage($entityType: CatalogImageEntity!, $entityId: ID!, $imageId: ID!) {
    removeCatalogImage(entityType: $entityType, entityId: $entityId, imageId: $imageId) { ${RESPONSE_FIELDS} }
  }
`

export const REORDER_CATALOG_IMAGES = gql`
  mutation ReorderCatalogImages($entityType: CatalogImageEntity!, $entityId: ID!, $imageIds: [ID!]!) {
    reorderCatalogImages(entityType: $entityType, entityId: $entityId, imageIds: $imageIds) { ${RESPONSE_FIELDS} }
  }
`

export const SET_CATALOG_IMAGE_COVER = gql`
  mutation SetCatalogImageCover($entityType: CatalogImageEntity!, $entityId: ID!, $imageId: ID!) {
    setCatalogImageCover(entityType: $entityType, entityId: $entityId, imageId: $imageId) { ${RESPONSE_FIELDS} }
  }
`
