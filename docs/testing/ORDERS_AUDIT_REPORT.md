# Orders V2 — Audit report

Scope: `/orders` (admin `src/container/orders/view`), `pkg-components` (KanbanDnd, SwipeableCard, Table, DropdownMenu),
`npm-pkg-hook` (orders, board, workflow hooks), backend `status_order`, `order_workflow`, `status_order_types`.
Date: 29 nov 2026. Branches at audit time: admin `feat/landing-redesign`, back `feat/employees-rbac`,
pkg-hook/pkg-components `feat/global-date-format` (all with unrelated staged work: not touched, not committed).

Legend: **C** = confirmed by reading code or running it, **H** = hypothesis pending validation.

## P0 — wrong data or broken feature

| # | Finding | Root cause | Evidence | Status |
|---|---|---|---|---|
| P0-1 | Header counters and filter chips count a fully refunded sale as CONCLUIDA (T-82319184 shows in "Concluidas" while the board puts it in DEVUELTAS). | `OrdersSummary` and `statusCounts` group by `statusOrder.name` (financial/historical status) instead of the board column the backend assigns (`boardColumnId`). | C — `view/index.tsx:242`, `OrdersSummary/index.tsx:12` | Fixed: single selector `model/orderBoard.ts` |
| P0-2 | Status filters do not match the board columns (no DEVUELTAS chip; an order moved to an internal column is filtered by its financial status). | Filter keyed by status **name** and evaluated with `orderStatusName`. | C — `utils/orders.ts:applyOrderFilters` | Fixed: filters keyed by column id |
| P0-3 | List view actions crash. | `ListOrders` expects `handlePrint/handleCopy/handleOpenSale`, the view passes `onOpen/onPrint/onPdf`. | C — `ListOrders/index.tsx` vs `view/index.tsx:733` | Fixed: ListOrders rewritten on `Table` |
| P0-4 | Order detail never shows loading or errors; retry and PDF props are ignored. | `ModalOrder` destructures props its interface does not declare; passes `loading={false}`. | C — `ModalOrder/index.tsx` | Fixed |

## P1 — UX/consistency problems with real impact

| # | Finding | Root cause | Status |
|---|---|---|---|
| P1-1 | Pink/red zone and card rotation while dragging/swiping; a "Eliminar producto" button does nothing. | Board wraps every card in `SwipeableCard` (`rotateOnSwipe`, `gradientAnimation`, `shake`, delete action) and `.list[data-over]` uses `--color-primary-red-bg`. | Fixed: no SwipeableCard on the board; neutral drop tokens |
| P1-2 | Invalid drops are discovered through an error toast. | KanbanDnd has no per-drag drop rule; workflow targets only checked after drop. | Fixed: `canDrop` at drag start (workflow, derived, and — after the independent audit — CONCLUIDA only for financially concluded orders); verified with keyboard drag on a DB copy |
| P1-3 | Card height: "Mover tarjeta" row + history accordion + duplicated status badge. | Handle row lives outside the card; history embedded per card; badge repeats the column. | Fixed: grip inside card header, history moved to detail, badge only for financial state |
| P1-4 | Obsolete footnote: "Cambiar una orden de estado requerirá conectar una mutación". | Stale copy; the mutation exists (`moveOrderBoardStatus`). | Fixed (removed) |
| P1-5 | A single global `movingCode` blocks moves of unrelated orders. | One slot for all pending moves. | Fixed: pending set per order |
| P1-6 | Every move refetches all orders (`refetch()` in `finally`). | No normalized identity for `StoreOrders`, so the cache could not be updated in place. | Fixed: `StoreOrders` key `idStore+pCodeRef`; internal moves update the entity; refetch only for financial flows / conflicts |
| P1-7 | PDF may use a stale order snapshot (`detail.order`). | Reuses local state captured when the detail was opened. | Fixed: always fetch the current sale |
| P1-8 | `DropdownMenu` not keyboard accessible (items `tabIndex=-1`, no focus management). | Component design. | Fixed (backward compatible) |
| P1-9 | Product count on cards shows "Consultar información de la orden". | `getAllSalesStore` query does not request `shoppingCarts`; `unidProducts` not used. | See ORDERS_IMPLEMENTATION_PLAN — `unidProducts` semantics checked before use |
| P1-10 | `ModalOrder` contained an unrelated external URL in a comment. | Stray comment. | Removed |

## P2

| # | Finding | Status |
|---|---|---|
| P2-1 | `presetRange` hardcoded `America/Bogota`. | Fixed: store timezone from `getDateFormatter().settings.timezone`, DST-safe (U) |
| P2-2 | `getAllSalesStore` accepts `min`/`max` but the use case ignores them: the whole date range is loaded. | Open — documented risk for 30-day ranges |
| P2-3 | `useOrdersFromStore` uses `network-only` + `notifyOnNetworkStatusChange`: every refetch flips loading. | Mitigated: view keeps cached data visible, only `initialLoading` shows skeletons |
| P2-4 | Column descriptions truncated in headers. | Fixed: description in an accessible tooltip (`title` + `aria-describedby`) |

## P3

- `FALLBACK_ORDER_STATUSES` fabricates ids `'0'..'5'` when the status query fails; only used for display. Kept, documented.
- `IconDost` is the registry name of the "more" (⋮) icon; kept and used on purpose.

## Retracted hypotheses

- "History causes N+1 queries on the board": **false**. `OrderBoardHistory` only queries when expanded. It was still removed from cards for density.
- "Backend lacks RBAC for workflow/status mutations": **false** since `feat/employees-rbac` — `operation-policies.ts` requires `settings:update` (statuses, priorities, workflow) and `orders:update` (moves).

## Independent audit — round 2 (venty-orders-quality-auditor)

| # | Finding | Status |
|---|---|---|
| A1 (P1) | Non-refunded orders showed the pre-discount gross (`totalProductsPrice`), refunded ones the settlement net: two figures for one order; amount sort used gross. | Fixed: settled sales use `settlement.netMinor`; others `netTotal`; sort uses the same value (U) |
| A2 (P2) | CONCLUIDA offered as target for orders not concluded financially (backend: FORBIDDEN_TRANSITION). | Fixed: `canMoveBetween(source, target, order)` uses `statusOrder.state` (U) |
| A3 (P2) | `pendingRefundMinor` not requested by the list query; fixture hid it. | Fixed: field added to `GET_ALL_ORDER_FROM_STORE` |
| A4 (P2, hypothesis) | A list refetch in flight can overwrite a confirmed internal move until the next refetch. | Fixed: `useBoardMoves` keeps a confirmed move until a fetch that started after the confirmation completes (U) |
| A5 (P3) | Pending guard read React state from the closure. | Fixed: synchronous ref guard |
| A6 (P3) | keyFields dropped the previous `StoreOrders:<id>` identity for legacy selections. | Fixed: fallback to `id` (U `apollo-cache-orders.test.ts`) |
| A7 (P3) | "⋯" could not close its own menu. | Fixed |
| A8 (P3) | Deep-linked detail without board column when outside the loaded range. | Fixed: `getOneSalesStore` requests `boardColumnId` and `itemsCount` |
| A9 (P3) | Unclassified orders bypassed column filters. | Fixed (U) |
| A10 (P3) | `new Set` per table row; `new Date` per render. | Fixed (memoized set; one clock per minute) |
| A11 (P3) | `itemsCount` gql description said null for no lines. | Fixed (description) |
| A12 (P3) | Concurrent column reorders cleared the optimistic order early. | Fixed (sequence guard); dropping an internal column among financial ones is clamped silently — documented |
| A13 (P3) | KanbanDnd: description moved to an info icon; `''` color no longer falls back. | Accepted (only consumer is the orders board) |
| A15 | Missing tests for optimistic rollback, RBAC UI, KanbanDnd `canDrop`, DropdownMenu keyboard. | Mostly fixed: rollback/race/guard (U), RBAC + store switch (E), DropdownMenu keyboard (U). KanbanDnd `canDrop` still manual only (RBD in jsdom) |

## Additional fix found by E2E

- 1024 / 390 px page overflow (1361 px): the screen-reader description inside each column header (`position:absolute`)
  had no positioned ancestor inside the scrolling board, escaped the clip and widened the page. Fixed with
  `position: relative` on `.board`; E2E asserts no page overflow (diff vs. a control route).

## Verification (29 nov 2026)

- Admin unit: `jest src/container/orders` + `src/__tests__/apollo-cache-orders.test.ts` — green (model 16, cache 2, others unchanged).
- Backend: sales 16/16 (incl. `itemsCount`), status_order/order_workflow/sales suites green; full backend suite 429 earlier in the day + 1 new test.
- E2E isolated stack `07-orders-board.flow.ts`: **6/6 passed** (real sale → CONCLUIDA with $ 14.000 and 2 productos; Mover a… targets; move + reload persistence; table semantics; deep link + close; 1024 and 390 px without page overflow).
- Browser on DB copy (front :3100 → back :4300): regression orders counted CONCLUIDA 1 / DEVUELTAS 1 / 1 reembolso pendiente; internal move = 1 network request (no list refetch); RECHAZADA opened the paid-cancellation dialog without moving; column reorder by keyboard persisted (sqlite checked); blocked columns during keyboard card drag; keyboard menu.
- Typecheck/lint: 0 errors in touched admin files; remaining errors in `container/orders/view` are pre-existing (`ViewOrder/index.tsx`, `orderLifecycle.ts`, `order-financials.ts`, `ModalQueries`). pkg-components keeps its pre-existing RBD typing errors (`TS2709`).
