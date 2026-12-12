# Auditoría de CSS sin uso

`front-admin-storev2` es el checkout de Next.js 15 auditado. La línea base incluye los cambios locales que ya estaban en ambos repositorios y usa el enlace local del frontal a `pkg-components`. Se retiraron **113 clases locales** de 42 módulos.

| Repositorio | Hojas CSS | CSS Modules | Archivos de código y marcado | Historias | Módulos editados | Clases retiradas |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `front-admin-storev2` | 166 | 164 | 897 | 0 | 21 | 68 |
| `pkg-components` | 216 | 200 | 821 | 146 | 21 | 45 |

Los archivos de código incluyen TypeScript, JavaScript y marcado local. Las historias forman parte de ese recuento. La búsqueda cruzó ambos repositorios y los puntos de entrada de Storybook, incluidos los imports por alias, clases pasadas por props, índices con literales o plantillas, variantes condicionales, pruebas, composiciones CSS y referencias en CSS global. Las búsquedas de nombres fuera de los importadores sirvieron para detectar posibles consumidores indirectos.

Para retirar un selector se comprobó que la clase local era necesaria para que coincidiera, incluso dentro de una media query o con una pseudoclase o pseudoelemento. En listas de selectores se retiraron únicamente las ramas verificadas. Se conservaron los selectores globales, las animaciones y los casos en que quedaban dudas de composición, alcance o consumo externo.

## Tamaño

| Medición | Antes, bytes | Después, bytes | Ahorro, bytes | Reducción |
| --- | ---: | ---: | ---: | ---: |
| Fuente de `front-admin-storev2` | 757 884 | 745 739 | 12 145 | 1,60 % |
| Fuente de `pkg-components` | 840 641 | 832 728 | 7 913 | 0,94 % |
| Fuente total | 1 598 525 | 1 578 467 | 20 058 | 1,25 % |
| CSS emitido por Next | 1 368 624 | 1 350 371 | 18 253 | 1,33 % |
| CSS emitido por Next, gzip | 285 315 | 282 150 | 3 165 | 1,11 % |
| CSS emitido por Storybook | 611 857 | 605 483 | 6 374 | 1,04 % |
| CSS emitido por Storybook, gzip | 155 756 | 154 666 | 1 090 | 0,70 % |

El peso de fuente anterior se reconstruyó sumando a los archivos actuales los bytes retirados en los módulos editados. Cada total de producción suma todos los archivos CSS emitidos por el build. La medición gzip comprime cada archivo por separado con nivel 9. El build Next incluye el CSS de la librería enlazada, así que sumar ambos builds duplicaría parte del ahorro. Los valores de build incluyen los cambios en la agrupación de chunks y representan el total emitido, con una carga diferente según la ruta.

## Scripts y evaluación

- `npm run css:audit` ejecuta `check-unused-css@0.5.7` en `src` del frontal o en `stories` de la librería. `npm run css:audit:assets` aplica el mismo chequeo al módulo adicional de `assets` en la librería. La integración fija las versiones con `npm exec`, de modo que la primera ejecución puede descargar los binarios sin cambiar las dependencias de la aplicación. [check-unused-css](https://www.npmjs.com/package/check-unused-css)
- `npm run css:audit:fallow` ejecuta Fallow 3.56.0 en modo informativo con `health --css`. En la línea base, `dead-code --unused-exports` marcó 167 exportaciones CSS en Next y cero en la librería. De las 167 de Next, 148 coincidieron con el informe de clases de `check-unused-css`. El informe de salud señaló 77 clases en Next y 117 en la librería, con alcance y heurísticas distintos. Fallow aporta una segunda señal y requiere verificar el grafo, las variantes y las clases globales antes de actuar. [Análisis CSS de Fallow](https://fallow.tools/docs/analysis/css-analysis/) · [Limitaciones](https://fallow.tools/docs/analysis/limitations/)
- `check-unused-css` pasó de 148 a 80 candidatos en Next y de 82 a 37 en las historias. También señaló 5 archivos con índices dinámicos y 7 referencias a clases ausentes en Next, y 9 archivos con índices dinámicos y 44 referencias a clases ausentes en las historias. Los módulos sin import reconocido quedaron en 4 y 6 respectivamente, más `assets/styles/Home.module.css` en la auditoría de activos. Los scripts de `check-unused-css` devuelven código 1 mientras existan hallazgos.

## Falsos positivos y casos conservados

| Caso | Verificación |
| --- | --- |
| Next · `src/container/404/styles.module.css` · `.container_404__content` | Fallow la reportó como exportación sin uso. `src/container/404/index.tsx` la referencia de forma directa. |
| Storybook · `stories/organisms/Home/FAQ/FAQ.module.css` · `.answer` y `.open` | `check-unused-css` las reportó. `FAQ/index.tsx` y `FAQ/FAQItem.tsx` contienen sus referencias y el estado de apertura. |
| Librería · `stories/atoms/AchievementBadge/styles.module.css` · `.rarity_epic` | Fallow la reportó. El componente genera el nombre con el prefijo `rarity_` y el estado `rarity`. |
| Librería · `stories/atoms/AnimationsNumber/index.tsx` · `fallowinterp` | Fallow informó un keyframe inexistente. La animación se produce con `keyframes` de styled-components y se interpola en la declaración `animation`. |
| Next · `src/container/Landing/shared.module.css` · `.sectionHeader` y `.button` | Son dependencias de `composes` para variantes consumidas por Landing. El componente Features también utiliza `styles[area]` para sus variantes. |
| Librería · `stories/molecules/PaymentMethods/styles.module.css` · `:global(.swiper-*)` | Swiper genera esas clases y estados en el DOM. Se conservaron las reglas que incluyen pseudoelementos y estados deshabilitados. |
| Librería · `.columnDragOverBefore`, `.columnDragOverAfter`, `.valid` y `.no-select` | Los archivos documentan estas clases como utilidades o compatibilidad para consumidores. |
| Next · `.anchor` en `order-page.module.css` | El archivo documenta su relación con el destino de desplazamiento. Se conservó ante un posible consumo indirecto. |

## Validación

- **Builds de producción.** `npm run next:build` y `npm run build-storybook` completaron antes y después.
- **TypeScript.** Los diagnósticos completos son idénticos antes y después en ambos repositorios. La comprobación reportó 1 089 errores existentes en Next y 1 178 en la librería.
- **ESLint.** La ejecución del frontal produjo 1 308 errores y 11 advertencias con los directorios de builds temporales excluidos. La librería produjo los mismos 39 errores antes y después. Los cambios de implementación se limitan a CSS y a los scripts de `package.json`.
- **Playwright.** Pasaron los 11 escenarios del escáner. La ejecución usó `jsbarcode` en una instalación temporal para generar las imágenes de prueba.
- **Comparación visual.** Chromium comparó 12 capturas de los builds antes y después, incluidas las rutas públicas de Next en escritorio y móvil y ocho escenarios de Storybook. Once fueron idénticas píxel a píxel. En la historia estrecha de Orders variaron 12 de 331 500 píxeles, por un nivel RGB en bordes de texto. El texto, el título y los errores de página coincidieron en los 12 escenarios.
- **Flujo de proveedores y compras.** Pasó el escenario autenticado de `12-purchases.flow.ts` con una base SQLite temporal. Verificó creación desde el proveedor, compra y pago, conservación del inventario y controles visibles en escritorio y móvil.

## Clases retiradas por archivo

### front-admin-storev2

| Módulo | Clases retiradas |
| --- | --- |
| `src/container/categories/styles.module.css` | `.headerIcon`, `.pageSizeField`, `.paginationDivider`, `.paginationInformation`, `.statusNavigation`, `.statusTab`, `.statusTabActive`, `.tabCount` |
| `src/container/clients/styles.module.css` | `.colActions`, `.colClient`, `.colContact`, `.colDate`, `.colNote`, `.colStatus` |
| `src/container/finance/cash/styles.module.css` | `.openingProgress`, `.openingTitle`, `.openingWizard`, `.previousHint`, `.validationBanner` |
| `src/container/Layout/styles.module.css` | `.toastContainer` |
| `src/container/main/styles.module.css` | `.goal_chart_action`, `.goal_chart_action_button`, `.main__store-button`, `.main__store-info`, `.main__store-initials` |
| `src/container/management/components/employees/styles.module.css` | `.activity_actions`, `.activity_loading`, `.activity_tag`, `.activity_text`, `.link_button`, `.table_scroll`, `.visually_hidden` |
| `src/container/management/components/roles/RoleForm.module.css` | `.muted`, `.role_meta` |
| `src/container/management/styles.module.css` | `.toggle_label` |
| `src/container/orders/view/components/ViewOrder/order-totals/order-totals.module.css` | `.counter`, `.error`, `.noteHeading`, `.noteTitle`, `.success`, `.textarea` |
| `src/container/orders/view/components/ViewOrder/refund-view/OrderRefundView.module.css` | `.financialHistory` |
| `src/container/orders/view/styles.module.css` | `.breadcrumb`, `.headingIcon`, `.intro`, `.introText`, `.liveDot`, `.liveHint`, `.rangeCaption`, `.scrollTip` |
| `src/container/product/list/actions.module.css` | `.list_item` |
| `src/container/product/list/styles.module.css` | `.link_button`, `.mono` |
| `src/container/product/update/styles.module.css` | `.product_link` |
| `src/container/product/view/styles.module.css` | `.movement` |
| `src/container/purchases/styles.module.css` | `.flags`, `.pager`, `.picker` |
| `src/container/reports/AnalyticsExport/styles.module.css` | `.headerIcon` |
| `src/container/store/StickyBoundaryCategories/styles.module.css` | `.confirm_dialog`, `.confirm_icon` |
| `src/container/store/styles.module.css` | `.confirm_dialog`, `.confirm_icon`, `.wrapper__filter`, `.wrapper__filter__wrapper` |
| `src/container/suppliers/styles.module.css` | `.pager` |
| `src/container/whatsapp/components/whatsapp-campaign.module.css` | `.characterCount`, `.labelRow` |

### pkg-components

| Módulo | Clases retiradas |
| --- | --- |
| `stories/atoms/Button/button.module.css` | `.button-secondary` |
| `stories/molecules/CardSetup/styles.module.css` | `.portada` |
| `stories/molecules/ContentQueryCard/ContentQueryCard.module.css` | `.cardnumber` |
| `stories/molecules/Inputs/InputQuery/InputQuery.module.css` | `.formContainerOrders`, `.quickFilters` |
| `stories/molecules/Inputs/InputSelect.js/styles.module.css` | `.input-wrapper__list-option--active`, `.input-wrapper__title--active`, `.input-wrapper__title--animated`, `.input-wrapper__title--disabled` |
| `stories/molecules/Inputs/InputTags/styles.module.css` | `.inputWrapper` |
| `stories/molecules/OrderDiscount_old/styles.module.css` | `.customInput` |
| `stories/molecules/OrderDiscount/styles.module.css` | `.customInput` |
| `stories/organisms/Bills/Bill.module.css` | `.columnSeparator`, `.separator` |
| `stories/organisms/CartDissert/styles.module.css` | `.contentCard-flex`, `.contentCardFlex` |
| `stories/organisms/Charts/horizontalBarChart.module.css` | `.activeDot`, `.activeHalo`, `.activeIndicator`, `.activeLine`, `.axisX`, `.endPoint`, `.endPointCore`, `.endPointHalo`, `.revealMask`, `.singlePoint` |
| `stories/organisms/DeliveryTime/DeliveryTime.module.css` | `.input` |
| `stories/organisms/grid_stack_react_pure_js_module/components/GridStack/GridStack.module.css` | `.dragLayerRoot`, `.dropIndicator`, `.header`, `.softDisplaced` |
| `stories/organisms/Orders/Orders.module.css` | `.commercial_context`, `.commercial_heading`, `.search_input` |
| `stories/organisms/RefundProductList/RefundProductList.module.css` | `.sr_only` |
| `stories/organisms/ScheduleLinearWeekly/ScheduleMobile/styles.module.css` | `.dayColumn`, `.hourCell`, `.scheduleGrid` |
| `stories/pages/GenerateSales/components/ProductsView/styles.module.css` | `.product__actions`, `.product__cardWrapper_selected` |
| `stories/pages/GenerateSales/styles.module.css` | `.container_circle`, `.header-info__discount-badge` |
| `stories/pages/SignedContract/SignedContract.module.css` | `.row-1` |
| `stories/pages/TeamRegister/TeamRegister.module.css` | `.content_carrusel` |
| `stories/pages/TermsAndCondition/TermsAndCondition.module.css` | `.content_carrusel` |

## Inventario de hojas analizadas

Las rutas son relativas a cada repositorio. Se incluyeron las hojas globales y las copias de terceros versionadas en el inventario y en el peso de fuente. Los directorios de dependencias y las salidas de compilación se excluyeron de este inventario.

<details>
<summary>front-admin-storev2 · 166 hojas</summary>

```text
src/app/globals.css
src/app/user-preferences.css
src/components/AuthBackButton/styles.module.css
src/components/CatalogGallery/Viewer.module.css
src/components/CommitmentsLocatorButton/styles.module.css
src/components/ElectronUpdateModal/styles.module.css
src/components/Loader/styles.module.css
src/components/SecurityNote/styles.module.css
src/container/404/styles.module.css
src/container/AccountLinks/styles.module.css
src/container/ChatStatistic/styles.module.css
src/container/DesktopHandoff/styles.module.css
src/container/EmployeeAccess/styles.module.css
src/container/Landing/components/Brand/styles.module.css
src/container/Landing/components/BusinessSolutions/styles.module.css
src/container/Landing/components/CallToAction/styles.module.css
src/container/Landing/components/Features/styles.module.css
src/container/Landing/components/FinancialOverview/styles.module.css
src/container/Landing/components/Footer/styles.module.css
src/container/Landing/components/FrequentlyAskedQuestions/styles.module.css
src/container/Landing/components/GettingStarted/styles.module.css
src/container/Landing/components/Header/styles.module.css
src/container/Landing/components/Hero/styles.module.css
src/container/Landing/components/LandingIcon/styles.module.css
src/container/Landing/components/PointOfSale/styles.module.css
src/container/Landing/components/ProductPreview/styles.module.css
src/container/Landing/components/Reveal/styles.module.css
src/container/Landing/components/TeamManagement/styles.module.css
src/container/Landing/shared.module.css
src/container/Landing/styles.module.css
src/container/Layout/AccessGuard.module.css
src/container/Layout/Footer/styles.module.css
src/container/Layout/QuickShortcuts.module.css
src/container/Layout/StoreSwitcher.module.css
src/container/Layout/styles.module.css
src/container/Login/QrLogin.module.css
src/container/Login/styles.module.css
src/container/PasswordRecovery/AuthNextSteps.module.css
src/container/PasswordRecovery/PasswordFields.module.css
src/container/PasswordRecovery/WhatsappRecovery.module.css
src/container/StatusTypeOrder/create/styles.module.css
src/container/TeamStore/styles.module.css
src/container/categories/styles.module.css
src/container/clients/styles.module.css
src/container/configuration/delivery/styles.module.css
src/container/configuration/legal/styles.module.css
src/container/configuration/notifications/styles.module.css
src/container/configuration/printers/styles.module.css
src/container/dashboard/helpers/AddComponentModal.module.css
src/container/dashboard/helpers/styles.module.css
src/container/finance/accounting/styles.module.css
src/container/finance/cancellations/CancellationsPage.module.css
src/container/finance/cash/CashPaymentSetup.module.css
src/container/finance/cash/cash-management.layout.module.css
src/container/finance/cash/styles.module.css
src/container/finance/refunds/Refunds.module.css
src/container/finance/taxes/styles.module.css
src/container/inventory/ReportGrid/styles.module.css
src/container/inventory/TopProducts/styles.module.css
src/container/inventory/Units/styles.module.css
src/container/inventory/dashboard/components/DashboardHeader/styles.module.css
src/container/inventory/dashboard/components/DashboardMetricCard/styles.module.css
src/container/inventory/dashboard/components/DashboardMetricGrid/styles.module.css
src/container/inventory/dashboard/components/DashboardPeriodFilter/styles.module.css
src/container/inventory/dashboard/components/InventoryPerformance/styles.module.css
src/container/inventory/dashboard/components/RecentOrders/styles.module.css
src/container/inventory/dashboard/components/SalesByCategoryChart/styles.module.css
src/container/inventory/dashboard/components/Sparkline/styles.module.css
src/container/inventory/dashboard/components/StockMovementsChart/styles.module.css
src/container/inventory/dashboard/components/WidgetError/styles.module.css
src/container/inventory/styles.module.css
src/container/invitation/styles.module.css
src/container/main/styles.module.css
src/container/management/components/employees/AccessQrModal.module.css
src/container/management/components/employees/EmployeeActivity/employeeActivity.module.css
src/container/management/components/employees/EmployeeCashSessions.module.css
src/container/management/components/employees/EmployeeProfile.module.css
src/container/management/components/employees/EmployeeSalesPanel.module.css
src/container/management/components/employees/styles.module.css
src/container/management/components/roles/RoleForm.module.css
src/container/management/components/roles/RoleList/styles.module.css
src/container/management/components/roles/permissionMatrix/PermissionMatrix.module.css
src/container/management/styles.module.css
src/container/merchant/MerchantEntry.module.css
src/container/merchant/components/Forms/steps.module.css
src/container/merchant/components/ProgressSteps.module.css
src/container/merchant/index.module.css
src/container/merchant/styles.module.css
src/container/merchant/success/page.module.css
src/container/orders/create/CashPOSPanel/styles.module.css
src/container/orders/create/CashRealtimeStatus/styles.module.css
src/container/orders/create/DeliveryCheckoutPanel/styles.module.css
src/container/orders/create/ModalSales/styles.module.css
src/container/orders/create/PaymentSetupNotice.module.css
src/container/orders/create/Prints.module.css
src/container/orders/create/ProductNotFoundDialog/styles.module.css
src/container/orders/create/RecoveryPanel/styles.module.css
src/container/orders/create/Sorry/styles.module.css
src/container/orders/create/SubItems/style.module.css
src/container/orders/create/Success/styles.module.css
src/container/orders/create/TipField/styles.module.css
src/container/orders/receipt-whatsapp/styles.module.css
src/container/orders/reconciliation/reconciliation.module.css
src/container/orders/styles.module.css
src/container/orders/view/components/BoardRejectFlow/styles.module.css
src/container/orders/view/components/ListOrders/styles.module.css
src/container/orders/view/components/ModalOrder/styles.module.css
src/container/orders/view/components/OrderBoardHistory/styles.module.css
src/container/orders/view/components/OrderWorkflowEditor/styles.module.css
src/container/orders/view/components/OrdersStates/styles.module.css
src/container/orders/view/components/OrdersSummary/styles.module.css
src/container/orders/view/components/OrdersToolbar/styles.module.css
src/container/orders/view/components/ViewOrder/OrderCard/styles.module.css
src/container/orders/view/components/ViewOrder/OrderLifecycleGuide/styles.module.css
src/container/orders/view/components/ViewOrder/OrderStatusBadge/styles.module.css
src/container/orders/view/components/ViewOrder/order-actions/order-actions.module.css
src/container/orders/view/components/ViewOrder/order-client-info/order-client-info.module.css
src/container/orders/view/components/ViewOrder/order-code-display/order-code-display.module.css
src/container/orders/view/components/ViewOrder/order-detail-client.module.css
src/container/orders/view/components/ViewOrder/order-header/order-header.module.css
src/container/orders/view/components/ViewOrder/order-items/order-items.module.css
src/container/orders/view/components/ViewOrder/order-notes/order-notes.module.css
src/container/orders/view/components/ViewOrder/order-page.module.css
src/container/orders/view/components/ViewOrder/order-quick-actions/order-quick-actions.module.css
src/container/orders/view/components/ViewOrder/order-totals/order-totals.module.css
src/container/orders/view/components/ViewOrder/refund-view/OrderRefundView.module.css
src/container/orders/view/components/ViewOrder/refund-view/RefundStatus/RefundStatus.module.css
src/container/orders/view/components/styles.module.css
src/container/orders/view/styles.module.css
src/container/product/create/Form/styles.module.css
src/container/product/create/StepActionButton/styles.module.css
src/container/product/create/StockSettings/styles.module.css
src/container/product/create/styles.module.css
src/container/product/create/uploadFilesProducts/styles.module.css
src/container/product/disable/DisableProductDialog.module.css
src/container/product/extras/ExtraEditDialog.module.css
src/container/product/extras/ExtraImageSlot.module.css
src/container/product/extras/Optional.module.css
src/container/product/extras/items.module.css
src/container/product/extras/styles.module.css
src/container/product/insights/styles.module.css
src/container/product/list/ProductCode.module.css
src/container/product/list/actions.module.css
src/container/product/list/styles.module.css
src/container/product/pos/styles.module.css
src/container/product/tax/styles.module.css
src/container/product/update/styles.module.css
src/container/product/view/styles.module.css
src/container/purchases/orders/PurchaseOrderForm.module.css
src/container/purchases/styles.module.css
src/container/reports/AnalyticsExport/styles.module.css
src/container/rewards/styles.module.css
src/container/seating/TablePreview/style.module.css
src/container/seating/TableSeating/style.module.css
src/container/store/StickyBoundaryCategories/styles.module.css
src/container/store/banner/StoreInfoPanel.module.css
src/container/store/deleteStore/styles.module.css
src/container/store/options/styles.module.css
src/container/store/styles.module.css
src/container/store/transferOwnership/styles.module.css
src/container/suppliers/SupplierProductSelection.module.css
src/container/suppliers/styles.module.css
src/container/tables/floor3d/style.module.css
src/container/tables/style.module.css
src/container/whatsapp/components/styles.module.css
src/container/whatsapp/components/whatsapp-campaign.module.css
```

</details>

<details>
<summary>pkg-components · 216 hojas</summary>

```text
assets/styles/Home.module.css
assets/styles/globals.css
assets/styles/tokens.css
stories/Layout/CreditMobilLayout/CreditMobilLayout.module.css
stories/assets/public/global.dark.css
stories/assets/public/global.light.css
stories/assets/public/styles.css
stories/atoms/AchievementBadge/styles.module.css
stories/atoms/ActiveLink/styles.module.css
stories/atoms/Barcode/styles.module.css
stories/atoms/Button/button.module.css
stories/atoms/Checkbox/Circular/styles.module.css
stories/atoms/Column/styles.module.css
stories/atoms/CopyToClipboard/CopyToClipboard.module.css
stories/atoms/Divider/Divider.module.css
stories/atoms/HorizontalScrollWrapper/jiraScrollHandle.module.css
stories/atoms/HorizontalScrollWrapper/styles.module.css
stories/atoms/Image/styles.module.css
stories/atoms/Loading/Loading/style.css
stories/atoms/LoadingButton/Loader.module.css
stories/atoms/Marquee/Marquee.module.css
stories/atoms/Marquee/styles.css
stories/atoms/Overline/styles.module.css
stories/atoms/Paragraph/Paragraph.module.css
stories/atoms/ProgressBar/styles.module.css
stories/atoms/QRCode/styles.module.css
stories/atoms/Ripple/RippleButton.module.css
stories/atoms/Row/styles.module.css
stories/atoms/StatusBadge/styles.module.css
stories/atoms/StatusTag/styles.module.css
stories/atoms/Tag/styles.module.css
stories/atoms/Text/text.module.css
stories/atoms/Tooltip/PositionTooltip/Tooltip.css
stories/molecules/Acordion/styles.module.css
stories/molecules/ActionList/styles.module.css
stories/molecules/AlertBox/AlertContent.module.css
stories/molecules/AlertInfo/styles.module.css
stories/molecules/AmountHighlight/styles.module.css
stories/molecules/AsideInfoStore/AsideInfoStore.module.css
stories/molecules/AvailableDaysView/styles.module.css
stories/molecules/Breadcrumbs/styles.module.css
stories/molecules/ButtonSuccess/styles.module.css
stories/molecules/CardOrder/CardOrder.module.css
stories/molecules/CardSetup/styles.module.css
stories/molecules/Carrusel/styles.module.css
stories/molecules/ChangeHistory/styles.module.css
stories/molecules/ChoicesHeader/styles.module.css
stories/molecules/CircularProgress/styles.module.css
stories/molecules/ContentQueryCard/ContentQueryCard.module.css
stories/molecules/CounterAnimation/CounterAnimation.module.css
stories/molecules/DateRange/DateRange.module.css
stories/molecules/DaySelector/styles.module.css
stories/molecules/DropDownMenuHeader/DropdownMenu.module.css
stories/molecules/DropdownMenu/styles.module.css
stories/molecules/FinancialActivityList/styles.module.css
stories/molecules/FinancialHistoryCard/styles.module.css
stories/molecules/FinancialLedger/styles.module.css
stories/molecules/HeaderSteps/HeaderSteps.module.css
stories/molecules/Inputs/AmountInput/components/styles.module.css
stories/molecules/Inputs/InputColor/styles.module.css
stories/molecules/Inputs/InputDate/styles.module.css
stories/molecules/Inputs/InputHooks/styles.module.css
stories/molecules/Inputs/InputPhone/styles.module.css
stories/molecules/Inputs/InputQuery/InputQuery.module.css
stories/molecules/Inputs/InputRange/styles.module.css
stories/molecules/Inputs/InputSelect.js/Components/LabelInput.module.css
stories/molecules/Inputs/InputSelect.js/styles.module.css
stories/molecules/Inputs/InputTags/styles.module.css
stories/molecules/Inputs/InputTimeHours/styles.module.css
stories/molecules/Inputs/PatternFormat/styles.module.css
stories/molecules/LayoutSwitcher/style.module.css
stories/molecules/NavigationButtons/NavigationButtons.module.css
stories/molecules/OperationStatus/styles.module.css
stories/molecules/OrderDiscount/styles.module.css
stories/molecules/OrderDiscount_old/styles.module.css
stories/molecules/Pagination/Pagination.module.css
stories/molecules/PaymentAlert/PaymentAlert.module.css
stories/molecules/PaymentBreakdown/styles.module.css
stories/molecules/PaymentMethods/styles.module.css
stories/molecules/PercentBadge/styles.module.css
stories/molecules/ProcessStepper/styles.module.css
stories/molecules/ProfileCard/styles.module.css
stories/molecules/Pulse/Pulse.module.css
stories/molecules/QuantityButton/styles.module.css
stories/molecules/QuantityButtonFloat/helpers/styles.module.css
stories/molecules/QuantityButtonFloat/styles.module.css
stories/molecules/ReportDateRangePicker/styles.module.css
stories/molecules/SearchBar/styles.module.css
stories/molecules/Side/styles.module.css
stories/molecules/Skeleton/styles.module.css
stories/molecules/Slider/styles.module.css
stories/molecules/SortableList/styles.module.css
stories/molecules/Sorter/Sorter.module.css
stories/molecules/StatusHistoryCard/styles.module.css
stories/molecules/Stepper/styles.module.css
stories/molecules/Steps/styled.module.css
stories/molecules/StepsNav/styles.module.css
stories/molecules/StockLevel/StockLevel.module.css
stories/molecules/SwipeableCard/styles.module.css
stories/molecules/ThemeToggle/ThemeToggle.module.css
stories/molecules/Toast/styles.module.css
stories/molecules/ToggleSwitch/styles.module.css
stories/molecules/TreeConnector/TreeConnector.module.css
stories/organisms/Aside/AppRail.module.css
stories/organisms/Aside/AsideBadge.module.css
stories/organisms/Aside/AsideRecents.module.css
stories/organisms/Aside/AsideSearch.module.css
stories/organisms/Aside/UserMenu.module.css
stories/organisms/Aside/helpers/CustomLinkAside.module.css
stories/organisms/Aside/styles.module.css
stories/organisms/AwesomeModal/styles.module.css
stories/organisms/BannerStore/styles.module.css
stories/organisms/BarcodeScanner/styles.module.css
stories/organisms/Bills/Bill.module.css
stories/organisms/CardOrderView/styles.module.css
stories/organisms/CardProductSimple/styles.module.css
stories/organisms/CardProducts/styles.module.css
stories/organisms/CartDissert/styles.module.css
stories/organisms/CashManagement/styles.module.css
stories/organisms/CategorieProducts/styles.module.css
stories/organisms/Charts/KmhGoalChart/KmhGoalChart.module.css
stories/organisms/Charts/RankingChart/RankingChart.module.css
stories/organisms/Charts/TrendChart/MetricTrendCard.module.css
stories/organisms/Charts/TrendChart/TrendChart.module.css
stories/organisms/Charts/horizontalBarChart.module.css
stories/organisms/CollapsiblePanel/styles.module.css
stories/organisms/CommitmentsLocator/styles.module.css
stories/organisms/ContactImportList/styles.module.css
stories/organisms/CreateExtra/styles.module.css
stories/organisms/DeliveryTime/DeliveryTime.module.css
stories/organisms/DeliveryTime/styles.module.css
stories/organisms/Devices/styles.module.css
stories/organisms/DraggableContainer/DraggableContainer.module.css
stories/organisms/ErrorBoundary/styles.module.css
stories/organisms/FloatingScanButtons/FloatingScanButtons.module.css
stories/organisms/GoalModal/GoalModal.module.css
stories/organisms/Header/styles.module.css
stories/organisms/HeaderOptions/styles.module.css
stories/organisms/Home/ButtonHeader/Button.module.css
stories/organisms/Home/FAQ/FAQ.module.css
stories/organisms/Home/Header/styles.module.css
stories/organisms/Home/Main/Main.module.css
stories/organisms/Home/RegistrationSteps/RegistrationSteps.module.css
stories/organisms/Home/styles.module.css
stories/organisms/ImageCropModal/styles.module.css
stories/organisms/ImageGallery/styles.module.css
stories/organisms/ImageProductEdit/components/ImageUploader/styles.module.css
stories/organisms/ImageProductEdit/styles.module.css
stories/organisms/InputFiles/styles.module.css
stories/organisms/InputTags/App.module.css
stories/organisms/KanbanDnd/styles.module.css
stories/organisms/LateralStoreInfo/lateralStoreInfo.module.css
stories/organisms/MessageNotices/styles.module.css
stories/organisms/MiniCardProduct/styles.module.css
stories/organisms/ModalDetailOrder/styles.module.css
stories/organisms/ModalProduct/ModalProduct.module.css
stories/organisms/OptionalExtraProducts/FormExtra.module.css
stories/organisms/OrderProductDetail/OrderProductBreakdown.module.css
stories/organisms/OrderProductDetail/OrderProductDetail.module.css
stories/organisms/Orders/Orders.module.css
stories/organisms/PendingOrdersManager/pending-orders.module.css
stories/organisms/Plan/styles.module.css
stories/organisms/ProductCheckout/styles.module.css
stories/organisms/RecipientPicker/styles.module.css
stories/organisms/RefundProductList/RefundProductList.module.css
stories/organisms/ResisesColumns/styles.module.css
stories/organisms/RewardsDashboard/styles.module.css
stories/organisms/RewardsProgression/styles.module.css
stories/organisms/ScheduleLinearWeekly/ScheduleMobile/styles.module.css
stories/organisms/ScheduleLinearWeekly/styles.module.css
stories/organisms/SettingsHub/styles.module.css
stories/organisms/SettingsPanel/styles.module.css
stories/organisms/SetupSchedule/styles.module.css
stories/organisms/StockEntryPanel/styles.module.css
stories/organisms/StockShortfallAlert/styles.module.css
stories/organisms/Table/section.module.css
stories/organisms/Table/styles.module.css
stories/organisms/TableFloor/styles.module.css
stories/organisms/TableSessionPanel/line.module.css
stories/organisms/TableSessionPanel/styles.module.css
stories/organisms/TableSessionPanel/summary.module.css
stories/organisms/UserProfile/Skeleton/skeletonUserProfile.module.css
stories/organisms/VirtualizedList/VirtualizedList.module.css
stories/organisms/WhatsAppComposer/styles.module.css
stories/organisms/grid_stack_react_pure_js_module/GridStack.module.css
stories/organisms/grid_stack_react_pure_js_module/components/DragLayer.module.css
stories/organisms/grid_stack_react_pure_js_module/components/DropIndicator/DropIndicator.module.css
stories/organisms/grid_stack_react_pure_js_module/components/GridStack/GridStack.module.css
stories/organisms/grid_stack_react_pure_js_module/components/ResizeHandles/ResizeHandles.module.css
stories/pages/CreditApplicationData/Card/Card.module.css
stories/pages/CreditApplicationData/CreditApplication.module.css
stories/pages/CreditApplicationData/DataDetail.module.css
stories/pages/DisabledProducts/styles.module.css
stories/pages/GenerateSales/AsideSales.module.css
stories/pages/GenerateSales/CashPaymentFields.module.css
stories/pages/GenerateSales/CashRoundingNotice.module.css
stories/pages/GenerateSales/SaleOverview/styles.module.css
stories/pages/GenerateSales/components/ProductsView/styles.module.css
stories/pages/GenerateSales/components/products-sales.module.css
stories/pages/GenerateSales/components/querys/styles.module.css
stories/pages/GenerateSales/styles.module.css
stories/pages/Home/Home.module.css
stories/pages/SignedContract/SignedContract.module.css
stories/pages/TeamRegister/IMEI/Imei.module.css
stories/pages/TeamRegister/Scan/Scan.module.css
stories/pages/TeamRegister/TeamRegister.module.css
stories/pages/TermsAndCondition/TermsAndCondition.module.css
stories/skeletons/LoaderSubItem/styles.module.css
styles.css
swiper.min.css
utils/cropperjs/dist/cropper.css
utils/cropperjs/dist/cropper.min.css
utils/cropperjs/src/css/cropper.css
utils/cropperjs/src/css/cropper.scss
utils/cropperjs/src/index.css
utils/cropperjs/src/index.scss
```

</details>
