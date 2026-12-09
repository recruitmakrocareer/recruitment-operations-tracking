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


## Follow-up components (2026-12-10)
- [Empty primitives](https://ui.shadcn.com/docs/components/empty): source adapted from shadcn/ui's official composable Empty component. Applied to EmptyState so empty, filtered, error, and completed states share consistent layout, icon treatment, message hierarchy, and action placement. Existing role announcements and Thai actions are preserved.
- KPI cards now compose the project's shadcn Card and Skeleton primitives directly; values, loading behavior, tones, and drill-down actions stay the same.
- ReUI badge and 21st.dev FilterToolbar were already ported in earlier commits; DataGrid keeps its existing TanStack v8 virtualization and URL/API sorting contract.
