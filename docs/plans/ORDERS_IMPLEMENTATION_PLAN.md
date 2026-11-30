# Orders V2 — implementation plan and persistent checklist

Update this file after each stage. Evidence: **U** unit, **I** backend integration (SQLite), **E** Playwright on the
isolated stack, **B** manual browser check on an isolated copy of the dev DB (front :3100 → back :4300), **—** not verified.

## Architecture decisions

1. **One presentation model** (`src/container/orders/view/model/orderBoard.ts`): selector + view model over
   `GetOrderBoardColumns` and `getAllSalesStore`. Groups orders once (O(n)), derives column counts, chip counts,
   header indicators, table rows, money aggregates (bigint minor units), allowed targets and column reordering.
   No state machine library: the backend already owns the rules; the client mirrors `canMoveBetween` only to
   prevent obviously invalid drops.
2. **Column of an order** = `boardColumnId` (server). Legacy fallbacks only when absent. Names never used as ids.
3. **Money** from `settlement` (minor units). `netTotal` is historical gross and is never used as current value.
4. **Apollo**: `StoreOrders` normalized by `idStore + pCodeRef` (unique per tenant table; store in the key isolates
   tenants). Internal moves: optimistic overlay per order → mutation → `cache.modify` of the entity (no refetch) →
   rollback on error. Financial moves: no optimism; server answer or authorized flow (BoardRejectFlow) + refetch.
   Conflicts (`STATUS_CONFLICT`, `SALE_REFUNDED`) refetch; workflow codes refetch the columns.
5. **Column order** persisted with the existing `updateOrderStatusPriorities` (no new mutation). Only internal
   STATUS columns; financial/derived keep their place (backend sorts them last).
6. **Items per order**: new field `StoreOrders.itemsCount` resolved from the same per-request batch as
   `settlement` (`SaleFacts.soldUnits`) — no extra query per order.
7. **Shared components** evolved backward-compatibly: `KanbanDnd` (`canDrop`, `handlePlacement`, `onColumnMove`,
   `headerActions`, neutral drop colors), `DropdownMenu` (keyboard), new `SortableList`.

## Files

| Repo | Files |
|---|---|
| admin | `view/index.tsx`, `view/model/orderBoard.ts` (+ `.test.ts`, `.fixtures.ts`), `components/DragOrders.tsx`, `ViewOrder/OrderCard/*`, `OrdersToolbar/*`, `OrdersSummary/*`, `ListOrders/*`, `ModalOrder/*`, `OrderWorkflowEditor/*`, `types/index.ts`, `styles.module.css`, `apollo/cache.ts`, `e2e/flows/07-orders-board.flow.ts`, docs; removed `DragOrders.test.ts` (covered by model tests) |
| pkg-components | `organisms/KanbanDnd/*`, `molecules/DropdownMenu/*`, `molecules/SortableList/*` (new), `molecules/index.tsx` (export) |
| pkg-hook | `useOrders/queries.ts` (`itemsCount`), `usePrintSaleTicket` (`as const`) |
| back | `sales/interfaces/graphql/sales.gql` + `resolvers/sales.resolver.ts` (`itemsCount`), sales integration test |

No database migration in this stage.

## Checklist (definition of done)

- [x] Board uses `GetOrderBoardColumns` (order, category, kind, lock, allowedTargets) — U, B
- [x] Columns in server order; financial last — B
- [x] Internal columns reorderable by DnD (board) and DnD/↑↓ (config) — B (keyboard DnD on board, ↑ in config)
- [x] Order persisted and synced to board + modal without reload — B (DB checked)
- [x] Financial/derived columns not reorderable — U, B (no handle)
- [x] Derived DEVUELTAS rendered as calculated financial column — B
- [x] Filters = counters = columns (by id) — U, B
- [x] Table = board semantics (status and financial label) — B, E
- [x] Detail synced with board changes (version key reopens it) — code; B partial
- [x] Compact readable cards — B
- [x] Delete removed from cards (SwipeableCard gone from the board) — B
- [x] Delete removed from status configuration (endpoint kept) — B
- [x] No financial capability removed (cancellation flow still opened from RECHAZADA) — B
- [x] History in detail (progressive disclosure) — B
- [x] No invasive DnD visuals (no rotation/pink; neutral drop states) — B
- [x] Accessible DnD alternative ("Mover a…", keyboard menu) — B
- [x] Apollo updates the entity on internal moves (1 request, no list refetch) — B (network log)
- [x] Optimistic errors roll back — U (`hooks/useBoardMoves.test.ts`: rollback, financial not optimistic, same-tick guard, refetch race)
- [x] Financial operations wait for the server — B (RECHAZADA → dialog, card stayed)
- [x] Pending refunds not counted as confirmed — U
- [x] Full refunds show correct net — U, B
- [x] Multi-tenant isolation — U (cache identity) + E (employee switches A ↔ B; store A order never shown in B)
- [x] Permissions gate each action — E (CAJA without orders:update: read-only board, no handles, no Mover a, no config)
- [x] Pagination (column "Mostrar más", table 25/page) — code; — not exercised with >25 rows
- [x] Date presets in the STORE timezone (DST-safe) — U (`orders.dates.test.ts`)
- [x] Deep link `?sale=` — B, E
- [x] Table preferences (resize/drag/sort persisted by `columnStorageKey`) — shared Table; — not exercised
- [x] Sale verified creation → board by E2E — E (real sale via public GraphQL)
- [x] DB integrity of moves/priorities checked on DB copy — B (sqlite queries)
- [x] Responsive 1440/1280/1024/768/390 without page overflow — E; 1920 B
- [x] Lint/typecheck of touched files; unit + backend suites — see test plan
- [x] Docs updated
- [x] Independent auditor agent — 2 rounds; round-2 findings fixed except A4 (hypothesis) and A15 (missing automated tests)

## Pending / risks

- Postgres: no local Postgres/Docker on this machine; concurrency locks only proven on SQLite.
- Refetch race (audit A4): fixed in `useBoardMoves` (confirmed moves survive older in-flight fetches).

- `getAllSalesStore` ignores `min`/`max`: 30-day ranges load every order (P2-2). Needs server pagination plus
  server counts per column before enabling it, otherwise counters would be wrong.
- Sticky column headers not implemented: RBD supports a single scroll parent (the board); an inner column scroll
  would break auto-scroll.
- pkg-components lint/type debt around RBD types (pre-existing `TS2709`) remains.
