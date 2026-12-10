# UI components and attribution

Stack: Tailwind CSS v4 (`@tailwindcss/vite`, utilities only, no Preflight until Phase 6) + shadcn/ui-style primitives (hand-written source, because the shadcn and 21st.dev registries are not reachable from the build sandbox; each file names the original component it follows).

Tokens: one set in `apps/web/src/theme.css` (CP AXTRA: Primary Blue #306FC7, Accent Teal #43938F, Warning #F6C24A, Danger #DA3832), mapped to Tailwind/shadcn names in `apps/web/src/tailwind.css`.

## Baseline (Phase 0, before Tailwind)
| asset | size | gzip |
|---|---|---|
| JS | 224.4 KB | 68.0 KB |
| CSS | 17.2 KB | 4.6 KB |

## Dependencies
| package | license | why |
|---|---|---|
| tailwindcss, @tailwindcss/vite | MIT | utility CSS |
| class-variance-authority | Apache-2.0 | component variants |
| clsx, tailwind-merge | MIT | `cn()` helper |
| lucide-react | ISC | icons |
| @fontsource/noto-sans-thai | OFL-1.1 | self-hosted Thai font (no external CDN) |

| @radix-ui/react-{dialog,alert-dialog,tooltip,popover,select,checkbox,dropdown-menu,slot} | MIT | accessible primitives behind the shadcn components |
| sonner | MIT | toast |

Later phases add @tanstack/react-table v8 + react-virtual (MIT); this file is updated per phase.

## Phase 2 primitives (`apps/web/src/components/ui/`)
Hand-written following shadcn/ui (new-york) source; reference pages: https://ui.shadcn.com/docs/components/<name>. 21st.dev registry not reachable from the sandbox. All animations removed; focus ring = `ring-[3px] ring-ring/40`.
button, input, select (Radix), checkbox (Radix), badge, card, tooltip, dialog, alert-dialog, popover, dropdown-menu, skeleton, sonner (Toaster).

## Phase 3 data grid
- `components/DataGrid.tsx`: @tanstack/react-table v8 (column/row model, manual sorting) + @tanstack/react-virtual (window virtualizer, active from 120 rows, spacer rows keep table semantics and the sticky header). Pattern: https://ui.shadcn.com/docs/components/data-table
- `gridSort.ts`: pure sort (open > closed > not vacant, then LEVEL_ORDER / chosen column) with unit tests.
- `components/InlineSelect.tsx`: shadcn Select + Saving / Saved / Error state in the cell.
- Removed: `components/DataTable.tsx` (replaced).

## Phase 4 KPI cards + Dashboard
- `components/KpiCard.tsx`: shadcn-Card look in Tailwind (left accent bar by tone, big value + unit, basis line, "ดูรายการ →" with chevron, hover/focus ring, Skeleton while loading, "ข้อมูลไม่เพียงพอ" when null).
- `components/BarCard.tsx`: Card of clickable bars (button + chevron) for every Dashboard breakdown and the Recruiter workload. Same drill-down query strings as before.
- Removed legacy `.tile` / `.bar` CSS.

## Phase 5 filter toolbar
- `components/FilterBar.tsx`: toolbar card (Input + `FilterSelect` (shadcn Select, '' = all so URL/API contract is unchanged) + Export Button), result count, removable filter chips (Badge + X), "ล้างตัวกรอง". "แสดงตำแหน่งที่ไม่ว่าง" = shadcn Checkbox + Tooltip. TooltipProvider is mounted in `main.tsx`.
- Removed legacy `.filters`, `.chip`, `.toggle` CSS.

## Phase 6 badges, empty state, toast, confirmation
- `StatusBadge` / `WaitBadge` / `ClosedBadge`: shadcn Badge + lucide icon + text (+ small second language). All plan / status values covered (unit-tested).
- `EmptyState`: empty / filtered (ล้างตัวกรอง) / error (ลองใหม่) / unconfigured / ok ("ทุกตำแหน่งมี Budget รองรับแล้ว").
- Toast: sonner (`ui/sonner.tsx`, mounted once in `main.tsx`); saving = loading toast, success auto-hides, error stays until closed.
- Dialogs: `ConfirmDialog` = shadcn AlertDialog (confirm button disabled + "กำลังส่ง…" after the first click); Note and acting-name modals = shadcn Dialog. Confirmations: unsaved data, delete Recruiter, confirm store data, report vacancy, reopen.
- Buttons in Drawer / Owners / list use shadcn Button. Removed: `components/Toast.tsx`, legacy `.toast`, `.modal*`, `.pill*`, `.skeleton`, `.empty`, `.quick`, `.spin`, `button.pri/.sec/.danger`, and every CSS animation / gradient.
- Still native (not part of the 8 replaced components): header nav buttons, form inputs/selects inside the Drawer and the Owners page.

## Bundle (gzip)
| | JS | CSS |
|---|---|---|
| Phase 0 baseline | 68.0 KB | 4.6 KB |
| After Phase 6 | 159.3 KB | 7.6 KB |
Fonts: Noto Sans Thai woff2 files (self-hosted, loaded by unicode-range).

## 21st.dev / ReUI sources (vendor/21st, reference only — nothing imports from vendor/)
| Component in app | Source | Licence (checked at the origin repo, 2026-12-09) |
|---|---|---|
| `components/ui/badge.tsx` | ReUI badge, `vendor/21st/reui-badge/badge.tsx` (https://reui.io/r/badge.json) | **MIT**, Copyright (c) 2025 Keenthemes Inc — `LICENSE.md` of https://github.com/keenthemes/reui (README badge also says MIT). Note: ReUI sells a separate Pro/Ultimate catalogue; the badge and data-grid come from the free MIT registry. |
| `components/FilterToolbar.tsx` | kuratlielia/arc-library `filter-toolbar` (https://docs.21st.dev/@kuratlielia/components/filter-toolbar) | **MIT**, Copyright (c) 2026 Elia Kuratli — `LICENSE` of https://github.com/kuratlielia/arc-library (package.json also "MIT") |
| `components/DataGridColumnHeader.tsx` + look of `DataGrid.tsx` / `Skeleton.tsx` | ReUI data-grid, `vendor/21st/reui-data-grid/` (column header, row/cell look, skeleton rows, empty row) — **visual/a11y parts only**; the table engine is not ported | **MIT**, same repo as above |

### Adaptations
- Badge: `@base-ui/react` (`useRender`/`mergeProps`) -> Radix `Slot` (`asChild`); colour tokens re-mapped to CP AXTRA; solid warning uses dark text (white on #F6C24A fails AA); added `neutral`; dark-mode variants removed.
- Filter toolbar: `motion` + `arc-motion-tokens` removed (no animation), CSS Module -> Tailwind + project tokens, sliding highlight replaced by `:focus` / `:hover` style; text moved to `labels.ts` (Thai). Keyboard model, focus hand-off, Escape and live-region announcements kept and covered by `test/filter-toolbar.e2e.cjs`.
- Data grid (decision: option A). Not ported: the ReUI table engine (TanStack v9 `Subscribe` / atoms, pinning, resizing, cell selection, `@base-ui/react` scroll area, in-frame scroll). `DataGrid.tsx` stays on TanStack Table v8 + react-virtual with whole-page scroll, sticky header, virtualisation from 120 rows, inline edit, closed rows and the card layout below 900px. Taken from ReUI: (1) column header = ghost button with direction icon (ArrowUp / ArrowDown / ChevronsUpDown, lucide), `aria-sort` on the `<th>`, Enter/Space via native button, focus ring; (2) row/cell look: spacing, hairline row separators, hover, focus ring (re-coloured with CP AXTRA tokens); (3) skeleton rows share the table cell style; (4) empty state is a full-width row inside the table so the header stays. No pagination (counter stays the full filtered total). No new dependency. Text stays in `labels.ts`.
- List scroll: list starts at the top (`history.scrollRestoration = 'manual'` + `scrollTo(0,0)` on mount); closing a Drawer restores the previous scroll position (`ScrollKeeper`). Covered in `test/grid-perf.e2e.cjs`.
- Data grid readability pass: row text 14px / header 13px (600, dark grey), `tabular-nums` on the grid (`align:'right'` column option for numbers; the list has none today), cell padding 6px 10px, fixed column widths (`colgroup`; store 11, dept 9, position 20, level 11, plan 19, status 18, recruiter 12 %), store name `nowrap` + ellipsis + `title`, inline-edit trigger = plain text + chevron (h-32px desktop, h-44px on cards), hover / focus background + 2px ring, read-only cells have no chevron. Grid column headers are Thai with a tooltip holding the full / English name (`T.grid` in `labels.ts`); Drawer, filters and Excel keep the full names. Empty states: `T.emptyState` (filtered = "ไม่พบตำแหน่งตามตัวกรองที่เลือก" + hint + "ล้างตัวกรอง"; no data = distinct text). Screenshots before the pass: `docs/ui-screenshots/before/`, after: `docs/ui-screenshots/`.
- Plan / status cells (table only): one short language per role via `cellLabel` in `labels.ts` - HR_STORE / AREA_HR Thai (สรรหาภายนอก · เลื่อนตำแหน่งภายใน · โยกย้ายภายใน · ชะลอ), ADMIN / TA / EXEC English code. Dropdown options, filters, Drawer and Excel keep the full `optLabel` ("EN · ไทย"); the cell tooltip (`title`) shows the full name.

## ยกเลิกการแจ้ง (void a cycle reported by mistake)

Principle: nothing is deleted. A cycle that HR reported by mistake is marked voided and, for every calculation, **never existed**.

**DB (V018)** — `vm.vacancy_cycle.voided_at / voided_by / void_note`. A vacancy whose every cycle is voided (cycle 1 voided) is hidden from the list, the KPIs and the report views; its Budget group is "ไม่ว่าง" again and can be reported again (the next `cycle_no` is `MAX + 1`, voided numbers are never reused).

**Where voided cycles are skipped**
| Place | Change |
|---|---|
| `apps/api/src/app.ts` `FROM` (current cycle `c`) | latest cycle with `voided_at IS NULL` (list, KPI aging / pipeline / workload, drill-down filters, Excel export) |
| `app.ts` `NOT_VOID_ONLY('v')` | added to `filterWhere` (list / export) and `/api/kpi` (total, open, by_plan, ...) |
| `app.ts` `filledRows` | a void-only vacancy is not the group's "closed vacancy" |
| `app.ts` `/api/kpi` Time to Fill | `cy.voided_at IS NULL` |
| `app.ts` `startNewCycle` / `syncCycle` / `POST .../reopen` | "current cycle" = latest non-voided; new `cycle_no` = `MAX(cycle_no) + 1` over all cycles |
| `apps/api/src/jobs.ts` `closeDueCycles` | skips voided cycles |
| `rpt.v_vacancy` (V018) | current cycle = latest non-voided; void-only vacancies excluded |
| `rpt.v_budget_vs_vacancy` (V018) | `vacancy_rows` / `vacancy_hc` exclude void-only vacancies (so Vacancy Rate matches) |
| `rpt.v_vacancy_dq` | unchanged (row level; closed rows never warn) — `npm run db:parity` stays 0 mismatches |

**API**
- `POST /api/vacancies/:id/void` `{ note? }` — HR_STORE / AREA_HR (own stores), TA, ADMIN; EXEC and other stores 403. Only the still-open current cycle: closed → 409 "รอบนี้ปิดแล้ว ยกเลิกการแจ้งไม่ได้", already voided → 409 "รอบนี้ถูกยกเลิกการแจ้งไปแล้ว". One transaction: set `voided_*` → restore the vacancy → audit `VOID` (`old_value` = plan / status / recruiter before, `new_value` = "ยกเลิกการแจ้งรอบที่ N · สาขา xxx", `note`).
- Restore: cycle 1 → plan / status / recruiter cleared and `closed_on` = today (Budget group "ไม่ว่าง"). Cycle 2+ → closed as the previous cycle left it: `closed_on` = previous cycle's effective date (or its close day) and plan / status / recruiter / HC / start date from the `REOPEN` audit snapshot (`apps/api/src/voidCycle.ts`; older audits carry plan / status / recruiter only). The earlier cycle's rows are not touched.
- `GET /api/admin/voids` (ADMIN, TA) — counts per store for the last 90 days + latest 50 (`?store=` filters the latest list).
- `/api/me` has `can_void`.

**UI** — button "ยกเลิกการแจ้ง" in the position drawer (open current cycle + `can_void`, `apps/web/src/voidCycle.ts`) → `ConfirmDialog` (optional note box; amber "TA เริ่มดำเนินการแล้ว" when a recruiter is assigned or the status is past Recruiting — warning only). The cycle table marks voided cycles; the history shows `VOID`. Dashboard (ADMIN / TA): card "ยกเลิกการแจ้งตามสาขา (90 วัน)" (EmptyState when none; click a store to filter the latest list). All text in `labels.ts` (`T.voidCycle`, `T.dash.void*`).

**Tests** — `api.int.test.ts` ("ยกเลิกการแจ้ง"), `apps/api/test/voidCycle.test.ts`, `apps/web/test/components.test.tsx`, `apps/web/test/void-cycle.e2e.cjs`.


## Follow-up components (2026-12-10)
- [Empty primitives](https://ui.shadcn.com/docs/components/empty): source adapted from shadcn/ui's official composable Empty component. Applied to EmptyState so empty, filtered, error, and completed states share consistent layout, icon treatment, message hierarchy, and action placement. Existing role announcements and Thai actions are preserved.
- KPI cards now compose the project's shadcn Card and Skeleton primitives directly; values, loading behavior, tones, and drill-down actions stay the same.
- ReUI badge and 21st.dev FilterToolbar were already ported in earlier commits; DataGrid keeps its existing TanStack v8 virtualization and URL/API sorting contract.

## Dashboard definitions, data status, AREA_HR picker, test-data flag (V019)

**Bilingual KPI text** — `KPI` / `FRESH` / `AREA` in `labels.ts` are `{ th, en }` pairs; `biParts()` puts the viewer's language first (Thai for HR_STORE / AREA_HR, English for ADMIN / EXEC / TA) and the other language second (tooltip / `title`). Business terms (Time to Fill, Vacancy Rate, HC) stay English in both. Every KPI card has the unit/scope line and an ⓘ button (`KpiCard info`, a real `<button>` so the tooltip opens on keyboard focus). Numbers always come from the API (`/api/kpi`, `/api/budget/summary`).
- "ตำแหน่งในระบบ" = every position ever reported vacant, closed ones included; beside it: "out of N budgeted headcount" (people, not a ratio of the record count; `budget_positions_total` = SUM `budget_hc` of the stores in the user's scope, additive field — no existing number changed).
- Open positions (records) vs Open Vacancy HC (people) are described separately; Vacancy Rate shows its formula; a scope line says which stores are counted.
- Time to Fill: "เฉลี่ย 10.9 วัน (วันปฏิทิน) จาก 4 รอบ" / "Average 10.9 calendar days from 4 cycles"; fewer than `TTF_MIN_SAMPLE` (10) cycles adds a small-sample warning.
- Recruiter card = average age of open positions (calendar days since recruiting started) with the cycle count (`workload[].aging_n`); "-" when none has started.

**Data status** — the old green/yellow "live" dot was the only signal and, in dev mode, was always "not connected": `EventSource` cannot send the `x-dev-user` header, so `/api/events` answered 401. Dev mode now passes the user as `?dev_user=` for that one URL (`auth.ts`; production still uses the App Service identity cookie). The header shows `DataStatus`: "อัปเดตอัตโนมัติ · ล่าสุด HH:mm" when the stream is open, otherwise "ข้อมูล ณ HH:mm (snapshot)", plus a refresh button; the data reloads when the tab becomes visible again. Behind a proxy that buffers or drops SSE (some Codespaces ports) the status simply stays on "snapshot" and the refresh / tab-return reload keeps the data fresh.

**AREA_HR** — store chips (code + name) on top; nothing is listed until a store is chosen (EmptyState "เลือกสาขาเพื่อดูรายการ"; the last store is remembered in `localStorage`, errors ignored); the secondary link "ดูรวมทุกสาขาของฉัน" asks without a store — the API still limits every answer to the user's own stores.

**V019 `is_test`** — `vm.vacancy_cycle.is_test` and `vm.audit_log.is_test` (default 0; set by hand, no API / UI). A flagged cycle is treated exactly like a voided one everywhere (`CYCLE_OK` in `app.ts`, `jobs.ts`, `rpt.v_vacancy`, `rpt.v_budget_vs_vacancy`, `/api/admin/voids`, Excel). The drawer's cycle table and history hide flagged rows from non-ADMIN; ADMIN sees them with a "ทดสอบ" badge. Nothing is deleted.

**Seed** — `seed.ts` no longer creates "Recruiter Demo A/B/C" (existing rows are left alone).

## Round 2 UX notes
- Wording: all text in `apps/web/src/labels.ts` as Thai/English pairs `p(th,en)`; `localize()` resolves by viewer role (HR_STORE/AREA_HR Thai first; ADMIN/TA/EXEC English first). `test/labels-audit.test.tsx` iterates every key per role; allowlist = `grid.*.tip` ("EN · TH" tooltips) + data names, user notes, stored audit rows, API validation messages, lookup labels, API keys, second-language tooltips. `test/lang-audit.e2e.cjs` checks the rendered pages.
- TA chips: counts from `GET /api/vacancies?facets=1` (`facets.by_status`, `no_recruiter`), computed under all other active filters, excluding voided / is_test. Each chip changes only its own filter.
- Owners (ADMIN): usage "N open · M total"; "Save all" sends one existing `PUT /api/admin/owners` per edited row and shows per-row results.
- Reported panel after HR creates a vacancy: summary, next step, how to cancel (ยกเลิกการแจ้ง).
- Responsive: `test/responsive.e2e.cjs` (375/768/1280/1920 × HR_STORE/AREA_HR/ADMIN) checks no horizontal overflow, ≥44px touch targets at ≤768px, long text inside cells; screenshots go to `apps/web/test-results/responsive/` (git-ignored).
