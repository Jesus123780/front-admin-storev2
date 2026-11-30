# Orders V2 — test plan and results

Kinds: **U** unit (jest, admin), **I** backend integration (jest, real migrations on SQLite), **E** Playwright on
the isolated stack (`npm run e2e:flows`, backend :4200 + fresh SQLite, front :3200 — never the dev DB),
**B** manual browser on a copy of the dev DB (front :3100 → back :4300). Mocks are not used as integration evidence.

## Automated

| Suite | Kind | Covers |
|---|---|---|
| `view/model/orderBoard.test.ts` | U | the 4 real regression orders: columns, counts (CONCLUIDA 1 / DEVUELTAS 1), metrics, money $28.000 / $7.000 / $21.000 with bigint, pending refund not deducted, netTotal not used, filters vs chip counts, unknown column → unclassified, allowed targets (workflow, final, derived), internal column reordering, `financeOf` |
| `OrderWorkflowEditor/draft.test.ts` | U | workflow draft rules |
| `helpers/settlement.test.ts` | U | settlement labels |
| `sales/__tests__/sales-indicators.integration.test.ts` | I | `StoreOrders.itemsCount` from real sales (2 and 1 units), cross-store → null; indicators |
| `order_workflow/__tests__/*.integration.test.ts` | I | statuses, workflow, board locks/transitions, concurrency, reorder ignores financial |
| `e2e/flows/07-orders-board.flow.ts` | E | real sale via public GraphQL (product → register → session → `registerSalesStore` with payment) → board CONCLUIDA with amount and items, "Mover a…" targets, move + reload persistence, table semantics, deep link + close, no page overflow at 1024 / 390 px |

## Mapping of the 41 requested scenarios

| # | Scenario | Status |
|---|---|---|
| 1–5 | create sale, persistence, GraphQL, table, column | E (07) |
| 6–7 | open detail, products/amounts | E (deep link) + B |
| 8 | move between allowed states | E + B (internal, optimistic, 1 request) |
| 9 | invalid transition | U + B (blocked columns during keyboard drag) |
| 10–11 | reorder columns + reload | B (board keyboard DnD, config ↑; DB verified) |
| 12–14 | create/edit state, transitions | I (backend) + B (UI) — no E yet |
| 15 | payment | E (sale with cash payment) |
| 16–21 | unpaid/paid cancellation, refunds partial/total/pending | I (existing sales/cancellation suites) + B (RECHAZADA opens paid flow) — **no E** |
| 22–23 | cash/accounting, notifications | I (existing suites) — **not re-run in E** |
| 24–25 | PDF, print | **not verified** (print adapter not mocked in E) |
| 26–29 | search, filters, table sort, pagination | B (filters) — **search/sort/pagination not exercised** |
| 30–31 | resize/reorder table columns | shared Table tests — **not exercised here** |
| 32 | deep link | E + B |
| 33–35 | offline, backend errors, out-of-order responses | code path (stale banner, sequence guard) — **not exercised** |
| 36 | two users on one order | backend `STATUS_CONFLICT` (I in workflow suite) — **no E** |
| 37 | store switch | **not verified** (cache key includes idStore) |
| 38 | insufficient permissions | **not verified in E** (gating in code; backend RBAC) |
| 39–41 | touch, keyboard, a11y | keyboard B (menu, card drag, column drag); touch and automated axe **not run** |

## Results (29 nov 2026)

See the final report in `ORDERS_AUDIT_REPORT.md` → "Verification".
