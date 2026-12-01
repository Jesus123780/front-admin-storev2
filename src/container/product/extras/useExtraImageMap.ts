'use client'

import { useQuery } from '@apollo/client'
import { useMemo } from 'react'

import { EXTRA_IMAGES, type ExtraImagesData } from './extraImages.queries'

/** exPid → stored image file name for the complements of a product. */
export const useExtraImageMap = (pId?: string | number | null): Map<string, string | null> => {
  const productId = pId === null || pId === undefined || pId === '' ? null : String(pId)
  const { data } = useQuery<ExtraImagesData>(EXTRA_IMAGES, {
    variables: { pId: productId },
    skip: productId === null,
    fetchPolicy: 'no-cache'
  })
  return useMemo(
    () => new Map((data?.ExtProductFoodsAll ?? []).map(extra => [String(extra.exPid), extra.extraImage])),
    [data]
  )
}

/** Adds `extraImage` to each complement so pkg-components can show it. */
export const withExtraImages = <T extends { exPid?: string | number | null }>(
  extras: T[] | null | undefined,
  images: Map<string, string | null>
): Array<T & { extraImage: string | null }> => {
  return (extras ?? []).map(extra => ({
    ...extra,
    extraImage: extra?.exPid === null || extra?.exPid === undefined ? null : images.get(String(extra.exPid)) ?? null
  }))
}
