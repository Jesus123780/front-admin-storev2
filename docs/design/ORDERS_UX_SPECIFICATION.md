# Orders V2 — UX specification

Module: `/orders` (admin). Companion docs: `docs/plans/ORDERS_IMPLEMENTATION_PLAN.md`,
`docs/testing/ORDERS_E2E_TEST_PLAN.md`, `docs/testing/ORDERS_AUDIT_REPORT.md`.

## 1. Principles → decisions

Each reference was used for one concrete decision; no pattern was adopted for its own sake.

| Source / law | Decision in Venty |
|---|---|
| Jira — configure columns (support.atlassian.com/jira-software-cloud/docs/configure-columns) | Columns are server configuration (`GetOrderBoardColumns`), reordered by dragging the column header handle; the column order never implies a workflow transition. |
| Atlassian Pragmatic DnD accessibility guidelines | Every drag has a non-drag alternative: card menu **Mover a…** (only allowed targets) and ↑/↓ buttons for statuses; RBD keyboard dragging (space + arrows) kept. |
| Linear board layout / density | One-line compact header; 272–304 px columns; 10 px card padding; 8 px gaps; status not repeated inside cards. |
| Shopify order status | Operational status (column) and financial state (settlement chip) are separate dimensions shown separately. |
| Stripe dashboard | Money is shown from server settlement in minor units, never recomputed from `netTotal`; refunded orders show *Original · Devuelto* and the net. |
| Square / Toast refunds & voids | A drag never moves money: dropping on RECHAZADA opens the authorized cancellation flow; refunds/cancellations are never optimistic. |
| Carbon data table | Table keeps sorting, resizing, column drag, per-user layout, right-aligned tabular amounts, client pagination of 25. |
| Material 3 adaptive | Master–detail side panel (`LateralModal`, 640 px; full width below that). |
| Hick | Secondary card actions grouped in one menu (⋯): Abrir, Copiar, Imprimir, PDF, Mover a… |
| Fitts | 32–36 px hit targets for toolbar/menu buttons; whole code text opens the detail. |
| Jakob | Kanban + table toggle, chips as filters, ⋯ menu: patterns users already know from Jira/Trello. |
| Tesler | Complexity (column assignment, money, allowed targets) lives in the model/backend, not in the user's head. |
| Gestalt (proximity, similarity) | Financial columns/chips share a dashed border; internal ones solid. |
| Nielsen #1 visibility | Sync state in the header (Actualizando / Actualizado / Sin conexión — última información). |
| Nielsen #5 error prevention | Disallowed columns are dimmed and refuse the drop **during** the drag (`canDrop`), not after. |
| Progressive disclosure | Financial lines appear only when something happened; board history lives in the detail, collapsed. |
| Recognition over recall | "Mover a…" lists names of allowed destinations instead of asking the user to remember the workflow. |
| Optimistic UI | Only internal, reversible moves are optimistic, with rollback; financial ones wait for the server. |
| Reduced motion | No rotation, shake, scale or gradient on cards; CSS honours `prefers-reduced-motion`. |

## 2. Domain rules the UI relies on (verified in backend code)

- Columns come from `getOrderBoardColumns` in server order: internal statuses by priority, then CONCLUIDA, DEVUELTAS (derived, `kind=DERIVED`, `id=REFUNDED`), RECHAZADA.
- Each order's column is `StoreOrders.boardColumnId` (backend: `boardColumnOf`), so a fully refunded sale whose `statusOrder` is still CONCLUIDA is in DEVUELTAS.
- `category`: FINANCIAL (CONCLUIDA, RECHAZADA, DEVUELTAS) vs INTERNAL; `locked` (final internal status: no internal exits, financial exits allowed); `allowedTargets` (internal targets when the workflow is on, `null` = free).
- `itemsDraggable=false` for RECHAZADA and DEVUELTAS; `acceptsDrop=false` for DEVUELTAS.
- `moveOrderBoardStatus` validates again (financial policy, workflow, optimistic `expectedStatusId`), RBAC `orders:update`. `expectedStatusId` is the source column id, which for STATUS columns equals `boardStatusId ?? idStatus` — derived columns never send moves because their cards are not draggable.

## 3. Information architecture

```
Pedidos   29/11 0:00 — 29/11 23:59   ● Actualizado
4 órdenes · 2 por gestionar · 1 concluida · 1 devuelta · 1 con reembolso pendiente
[Tablero|Lista] [Hoy Ayer 7 días 30 días 📅Rango] [🔍 Buscar código] [Más recientes ▾] [↻] [⚙]
(Todas 4) (● ESPERA 0) (● ACEPTADA 1) … (┆CONCLUIDA 1┆) (┆DEVUELTAS 1┆) (┆RECHAZADA 0┆)
┌⋮⋮ ACEPTADA  Interno  ⓘ 1┐ ┌⋮⋮ LISTOS Interno 🔒Final 1┐ ┌ CONCLUIDA Financiero 1┐ ┌ DEVUELTAS Calculada 1┐
│⠿ #T-11203789  hace 5m ⋯│ │⠿ #T-30146960    8:52  ⋯│ │⠿ #T-18344145   8:55 ⋯│ │  #T-82319184   9:00 ⋯│
│  $7.000                 │ │  $7.000                 │ │  $7.000               │ │  $0 neto             │
│  2 productos            │ │  1 producto             │ │  Reembolso pendiente  │ │  Original $7.000 ·   │
└─────────────────────────┘ └─────────────────────────┘ └───────────────────────┘ │  Devuelto $7.000     │
                                                                                   │  Devuelta totalmente │
```

### Indicator definitions (all from the same grouping as the columns)

| Indicator | Definition |
|---|---|
| órdenes | orders in the query after column filters |
| por gestionar | orders in INTERNAL columns |
| concluidas | orders in the CONCLUIDA column now (fully refunded ones are not) |
| devueltas | orders in DEVUELTAS |
| con reembolso pendiente | `settlement.refundPending` (money not counted as returned) |
| rechazadas | orders in RECHAZADA |

Zero-valued secondary indicators are hidden. Money totals are **not** shown in the header: the orders view is not revenue nor cash (see finance dashboard); money per order is on cards, table and detail.

## 4. Card (default: compact operational)

Alternatives evaluated: (1) compact operational, (2) kitchen (items list, big timer), (3) administrative/financial (all amounts). Chosen: **(1)** — the board is used to move orders through operation; kitchen needs product lines the list query does not load (would require `shoppingCarts` per order), and the financial variant is the table/detail. Financial lines appear progressively on (1).

- Level 1: drag handle, `#code` (opens detail), elapsed time (`hace N min` < 1 h, then local time), ⋯ menu.
- Level 2: amount (net once refunded), `N productos` (`StoreOrders.itemsCount`, server sum of line quantities), client when present. Null fields render nothing.
- Level 3 (conditional): Original · Devuelto, chip *Devuelta totalmente / parcialmente / Reembolso pendiente / Cancelada sin cobro*.
- Removed: SwipeableCard (delete / comment no-op actions, rotation, shake, gradient), per-card history, duplicated status badge.

## 5. Board interactions

- Card drag: handle inside the card. On drag start every column is evaluated with `canMoveBetween`; disallowed ones are dimmed (`data-drop=blocked`) and refuse the drop. Allowed ones show a dashed outline; hover is blue (no red).
- Column drag: `⋮⋮` handle on internal columns only (financial/derived not draggable), only when no column filter is active and the role has `updateOrderStatusPriorities`. Optimistic order, persisted with `updateOrderStatusPriorities`, rolled back on error; refetches `GetOrderBoardColumns`, workflow and status list.
- Per-order pending state ("Guardando…"); other cards stay operable.
- Column help: `ⓘ` with tooltip + screen-reader description instead of a truncated line.

## 6. Status configuration (modal "Estados y flujo de órdenes")

- Tabs **Estados** / **Flujo**.
- Estados: internal statuses in board order, draggable (SortableList) and ↑/↓; Propio/Sistema tags; Final tag when the workflow is on; *Editar* inline; *Eliminar* (inline confirmation) only for the store's own internal statuses (*Propio*, seeded ESPERA…LISTOS included; only PENDIENTE/CONCLUIDA/RECHAZADA are *Sistema*) that the workflow does not reference (no transition, not final); the backend also refuses system, financial and in-use statuses; "+ Nuevo estado" opens a collapsible form. Financial statuses read-only in a separate dashed block.
- Flujo (plain language): mode cards «Libre» / «Paso a paso»; one numbered step per internal status (board order; no step is a start: sales are born in CONCLUIDA and can move from a financial column to any internal one) with toggle chips «Después puede ir a →» and «🏁 Aquí termina»; one-click «Usar el orden del tablero» (a→b→…, last one ends) and «Empezar de cero»; one fixed informative line under the explanation: «Las ventas llegan al tablero en CONCLUIDA; desde ahí puedes moverlas a cualquier paso.» (a step nobody leads to is not flagged); per-step alerts only for stuck steps (error), plus one summary line that counts only stuck steps; version conflict reload.
- Each control is gated by its own RBAC operation (create / update / priorities / workflow).

### Why LISTOS shows "Final" and EMPACADO after it

Not a bug of position: "Final" is the persisted `order_workflow_locks` row for LISTOS (the store marked it), and EMPACADO was created later by the store, so it receives `priority = max(internal) + 1` and appears after the seeded ones (ESPERA…LISTOS) until reordered. Order and transitions are independent by design (reordering never edits transitions).

## 7. Acceptance criteria

See checklist in `docs/plans/ORDERS_IMPLEMENTATION_PLAN.md` (each item links to its test or manual evidence).
