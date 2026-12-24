'use client'

import {
  useImageStore,
  useSchedules,
  useStore
} from 'npm-pkg-hook'
import type { IStoreInterface, StoreSchedule } from 'pkg-components'
import {
  BannerStore,
  useDateFormatter,
  useStoreOpenStatus
} from 'pkg-components'
import React, {
  memo,
  useCallback,
  useContext,
  useEffect,
  useState
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import { resolveStoreBanner } from '../../../utils/images/storeCategoryBanner'
import { storeImageUrl } from '../../../utils/images/storeImageUrl'
import { type StoreInfo, StoreInfoPanel } from './StoreInfoPanel'

interface BannerProps {
  isMobile: boolean
  isTablet: boolean
  store: IStoreInterface
}

const getImageUrl = storeImageUrl

export const Banner = ({
  isMobile,
  isTablet,
  store
}: BannerProps) => {
  const { sendNotification } = useContext(Context)

  // --------------------------------------------------
  // IMAGE STORE
  // --------------------------------------------------

  const {
    altLogo,
    srcLogo,
    fileInputRef,
    fileInputRefLogo,
    setPreviewImg,
    setPreviewImgLogo,
    HandleDeleteBanner,
    handleInputChangeLogo,
    handleUpdateBanner,
    handleDeleteLogo,
    hasLogo,
    initialState,
    isUpdatingBanner,
    onTargetClick,
    onTargetClickLogo,
    src
  } = useImageStore({
    idStore: store?.idStore ?? undefined,
    sendNotification
  })

  // --------------------------------------------------
  // INITIALIZE BANNER FROM STORE
  // --------------------------------------------------

  /**
   * Al cargar o cambiar la tienda, utilizamos el nombre
   * del archivo almacenado en store.banner.
   *
   * El endpoint /api/images/[filename] se encarga de
   * devolver la imagen o el placeholder correspondiente.
   */
  /**
   * Muestra el banner del servidor solo cuando ya está descargado, para que
   * el cambio desde la vista previa local no deje el banner en blanco.
   */
  const showBanner = useCallback((bannerUrl: string) => {
    const img = new window.Image()
    img.onload = img.onerror = () => {
      setPreviewImg(prev => prev.src === bannerUrl ? prev : { alt: '', src: bannerUrl })
    }
    img.src = bannerUrl
  }, [setPreviewImg])

  useEffect(() => {
    const bannerUrl = getImageUrl(store?.banner)

    if (!bannerUrl) {return}

    showBanner(bannerUrl)
  }, [store?.banner, showBanner])

  // --------------------------------------------------
  // INITIALIZE LOGO FROM STORE
  // --------------------------------------------------

  useEffect(() => {
    const logoUrl = getImageUrl(store?.Image)

    if (!logoUrl) {return}

    setPreviewImgLogo({
      altLogo: altLogo ?? '',
      srcLogo: logoUrl
    })
  }, [store?.Image, altLogo, setPreviewImgLogo])

  // --------------------------------------------------
  // STORE SUBSCRIPTION
  // --------------------------------------------------

  /**
   * Mantiene sincronizadas las imágenes cuando el store
   * se actualiza desde useStore.
   */
  useStore({
    callback: (data: Partial<IStoreInterface>) => {
      const bannerFilename = data?.banner ?? store?.banner
      const logoFilename = data?.Image ?? store?.Image

      const bannerUrl = getImageUrl(bannerFilename)
      const logoUrl = getImageUrl(logoFilename)

      if (bannerUrl) {
        showBanner(bannerUrl)
      }

      if (logoUrl) {
        setPreviewImgLogo({
          altLogo: altLogo ?? '',
          srcLogo: logoUrl
        })
      }
    }
  })

  // --------------------------------------------------
  // SCHEDULES
  // --------------------------------------------------

  const [dataSchedules, { loading: lsc }] = useSchedules({
    schDay: 1
  })

  // Mismas reglas que /schedules: zona del comercio, días cerrados, segundos, 24:00, cruces de
  // medianoche y «Abierto 24/7».
  const { settings } = useDateFormatter()
  const openAll = (store as { scheduleOpenAll?: boolean | null } | undefined)?.scheduleOpenAll === true
  const status = useStoreOpenStatus({
    locale: settings.locale,
    openAll,
    schedules: Array.isArray(dataSchedules) ? dataSchedules as StoreSchedule[] : [],
    timeZone: settings.timezone
  })

  const isLoading = lsc
  const isEmtySchedules = dataSchedules?.length === 0

  // --------------------------------------------------
  // ACTIONS
  // --------------------------------------------------

  const [showInfo, setShowInfo] = useState(false)
  const { can } = useAccess()
  // ?edit=info (from /setup): open the info panel straight in edit mode, once.
  const [editOnOpen, setEditOnOpen] = useState(false)
  useEffect(() => {
    const url = new URL(window.location.href)
    if (url.searchParams.get('edit') !== 'info') {return}
    setShowInfo(true)
    setEditOnOpen(true)
    url.searchParams.delete('edit')
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
  }, [])

  // --------------------------------------------------
  // BANNER PROPS
  // --------------------------------------------------

  const props = {
    altLogo,
    fileInputRef,
    fileInputRefLogo,
    HandleDeleteBanner,
    handleInputChangeLogo,
    onShowInfo: () => setShowInfo(true),
    hasBanner: Boolean(store?.banner),
    handleUpdateBanner,
    handleDeleteLogo,
    hasLogo: hasLogo && Boolean(store?.Image),
    isEdit: true,
    isEmtySchedules,
    isLoading,
    isUpdatingBanner,
    isMobile,
    isTablet,
    onTargetClick,
    onTargetClickLogo,

    // Vista previa o banner propio; si el comercio no tiene, el de su categoría.
    src: resolveStoreBanner({
      categoryName: store?.cateStore?.cName,
      current: src,
      isStoreReady: Boolean(store?.idStore),
      placeholder: initialState.src,
      uploadedUrl: getImageUrl(store?.banner)
    }),

    // El logo se mantiene completamente independiente.
    srcLogo,

    open: status.text,

    openNow: status.open,

    // No sobrescribimos Image con la imagen del banner.
    store
  }

  return (
    <>
      <BannerStore {...props} />
      <StoreInfoPanel
        show={showInfo}
        onHide={() => { setShowInfo(false); setEditOnOpen(false) }}
        startEditing={editOnOpen}
        store={store as StoreInfo}
        statusText={props.open}
        openNow={Boolean(props.openNow)}
        canEdit={can('settings', 'update')}
      />
    </>
  )
}

export const ManageBanner = memo(Banner)