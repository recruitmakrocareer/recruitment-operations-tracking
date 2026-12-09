

## Follow-up components (2026-12-10)
- [Empty primitives](https://ui.shadcn.com/docs/components/empty): source adapted from shadcn/ui's official composable Empty component. Applied to EmptyState so empty, filtered, error, and completed states share consistent layout, icon treatment, message hierarchy, and action placement. Existing role announcements and Thai actions are preserved.
- KPI cards now compose the project's shadcn Card and Skeleton primitives directly; values, loading behavior, tones, and drill-down actions stay the same.
- ReUI badge and 21st.dev FilterToolbar were already ported in earlier commits; DataGrid keeps its existing TanStack v8 virtualization and URL/API sorting contract.
