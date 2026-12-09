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

Later phases add Radix primitives (MIT), @tanstack/react-table v8 + react-virtual (MIT), sonner (MIT); this file is updated per phase.
