# Resume Morpher design system

This file is the source of truth for the Resume Morpher workbench UI. Tokens live in `src/app/globals.css`. Components live in `src/components/ui/`. The app shell is `src/components/MorpherApp.tsx`.

## How the two references were combined

The app has two modes. Light mode keeps the syllabus glass system. Dark mode restyles the whole chrome from the node generator. The branch graph uses the node-generator layout in both modes.

**Light mode: syllabus glass UI** (`internal/design-refs/syllabus-glass.jpg` in the Project store). This is the default.

Taken from that screen:

- Soft lavender page wash
- Frosted white cards with large corner radius and a light inner highlight
- Pill controls: black primary actions, white secondary chips, segmented pill tabs
- Clear hierarchy: small muted greeting/label, large title, then cards
- Soft shadows and generous card padding
- High-contrast dark text on light surfaces

**Dark mode and the branch graph: node generator UI** (`internal/design-refs/node-generator.png`).

Taken from that screen:

- Near-black page, charcoal cards, light text
- Dotted graph canvas
- Rounded node cards with a header dot, a kind label, and side ports
- Curved wires from a parent card to each child card
- A warm glow on the checked-out node
- Labeled fields, compact inputs, and status dots

**Not copied:**

- Education-course content, video chrome, or syllabus navigation
- Image-generator product chrome or the neon Generate button
- Low-contrast gray body text from either reference

A masthead toggle switches light and dark. The choice is stored in `localStorage` under `resume-morpher-theme`. Light stays the default when nothing is stored. An inline boot script applies a saved dark choice before paint.

In light mode, resume Markdown, diff lines, and the ATS preview stay near-black on an opaque white sheet. In dark mode those reading surfaces use `#16141b` with `#f4f1f8` text. Glass is for chrome, never for resume body text.

The ui-ux-pro-max `--design-system` search for a resume editor returned a navy Swiss palette and a product-demo landing pattern. Those results were rejected. The user-specified references override the generic search. The search did support glassmorphism as a light-mode style, 4.5:1 text contrast, visible focus, and reduced motion. Plus Jakarta Sans was kept from the search because it matches the rounded, readable syllabus type better than the previous IBM Plex Carbon look.

## Tokens

### Color

Primitives:

| Token | Value | Role |
| --- | --- | --- |
| `--lavender-50` | `#f7f4fc` | Page highlight |
| `--lavender-100` | `#efeaf8` | Page wash |
| `--lavender-200` | `#e2d8f3` | Featured / selected wash |
| `--lavender-300` | `#cfc3ea` | Hairline on lavender |
| `--ink-900` | `#16131f` | Primary text, primary button |
| `--ink-700` | `#3d3750` | Secondary text |
| `--ink-500` | `#5c5670` | Muted labels, still ≥4.5:1 on white |
| `--white` | `#ffffff` | Opaque reading surfaces |
| `--glass` | `rgb(255 255 255 / 0.78)` | Card fill |
| `--glass-strong` | `rgb(255 255 255 / 0.92)` | Nested / input fill |
| `--positive` | `#1f7a45` | Pass, applied |
| `--warning` | `#8a6a00` | Hold, needs-data |
| `--error` | `#b42318` | Reject, fetch error |
| `--dot-saved` | `#8b849c` | Stage dot |
| `--dot-packet` | `#6b5b95` | Stage dot |
| `--dot-applied` | `#1f7a45` | Stage dot |
| `--dot-interview` | `#7c4dbe` | Stage dot |
| `--dot-offer` | `#0f766e` | Stage dot |
| `--dot-closed` | `#16131f` | Stage dot |

Semantic aliases used in components: `--background`, `--on-surface`, `--on-surface-variant`, `--primary`, `--on-primary`, `--primary-container`, `--surface-glass`, `--focus`, `--positive-bg`, `--warning-bg`, `--error-bg`.

Dark mode remaps those aliases on `html[data-theme="dark"]`. Page background becomes `#100e14`. Primary actions invert to a light fill with ink text. Muted labels use `#c9c2d6` so they stay at or above 4.5:1 on the dark surfaces.

Graph tokens: `--graph-bg`, `--graph-dot`, `--graph-node`, `--graph-wire`, `--graph-master`, `--graph-role`, `--graph-job`. Light graph canvas is `#f4f0fa` with muted dots. Dark graph canvas is `#0c0c0e` with faint white dots, matching the node generator.

Do not put resume text on translucent glass. Diff add/remove rows use opaque tinted backgrounds.

### Type

| Token | Value |
| --- | --- |
| `--font-ui` | Plus Jakarta Sans, system sans |
| `--font-mono` | IBM Plex Mono, ui-monospace |
| `--display-size` | `clamp(1.75rem, 1.4rem + 1.2vw, 2.35rem)` |
| `--headline-size` | `clamp(1.15rem, 1.05rem + 0.4vw, 1.4rem)` |
| `--subhead-size` | `1.05rem` |
| `--body-size` | `1rem` |
| `--label-size` | `0.75rem` |
| `--resume-size` | `1rem` |
| `--resume-leading` | `1.65` |

UI labels are sentence case, not Carbon uppercase tracking. Branch names, URLs, and commit ids stay mono. Resume preview uses `--font-ui` at `--resume-size` with `--ink-900`.

### Spacing

4px base: `--space-xs` 4, `--space-sm` 8, `--space-md` 16, `--space-lg` 24, `--space-xl` 32, `--space-2xl` 48.

Page padding is 24px desktop, 12px under 640px. Card padding is 20px. Dense workbench groups use 8px gaps.

### Radius

| Token | Value | Use |
| --- | --- | --- |
| `--radius-sm` | `10px` | Compact inputs, score tiles |
| `--radius-md` | `16px` | Nested panels, stage cards |
| `--radius-lg` | `24px` | Main glass cards |
| `--radius-pill` | `999px` | Buttons, chips, tabs, search-like fields |

### Shadow

| Token | Value |
| --- | --- |
| `--shadow-1` | `0 8px 28px rgb(70 52 110 / 0.08)` |
| `--shadow-2` | `0 16px 40px rgb(70 52 110 / 0.12)` |
| `--shadow-inset` | `inset 0 1px 0 rgb(255 255 255 / 0.7)` |

Glass cards also use `backdrop-filter: blur(18px)` and a 1px `rgb(255 255 255 / 0.65)` border.

### Motion

`--dur-micro` 120ms, `--dur-short` 220ms, `--ease-out` `cubic-bezier(0.16, 1, 0.3, 1)`. Honor `prefers-reduced-motion`.

## Component specs

Only components the app uses.

### Button

Pill, min-height 44px (36px compact). Variants: primary (ink fill, white label), secondary (white fill, ink label, light border), ghost (transparent), danger (white fill, error label). Disabled opacity 0.5. Focus ring uses `--focus`.

### Card

Glass surface, `--radius-lg`, `--shadow-1`, 20px padding. Nested cards use `--glass-strong` and `--radius-md`. Section header: muted label, then headline.

### Field, Input, Select, Textarea

Workbench pattern: visible `<label>` above the control. Input/select height 40px compact, 44px default. Pill radius on single-line fields. Textarea uses `--radius-md`. Fill `--glass-strong`, 1px lavender border, ink text. Error state: 2px error border. Resume editor textarea is opaque white, 16px type, ink text.

### Tag

Pill chip, 24px height. Tones: default, master, role, positive, warning, error, plus one class per application stage. Stage chips always include the stage word, not color alone.

### StatusDot

8px circle. Used beside stage names, critic pass/hold, and storage mode. Always paired with a text label.

### Tabs

Pill track on a lavender wash. Active tab is a white pill with ink text. Inactive tabs are muted ink. `role="tablist"` / `role="tab"`.

### Notice

Glass bar, 16px radius. Error/positive/warning swap the wash. Dismiss is a ghost compact button.

### KpiTile

Glass tile. Value in tabular figures, 1.75rem. Key tile gets a lavender featured wash.

### StageBoard / Branch list / Branch graph

Stage columns are nested glass wells. Cards are white, 16px radius. Active card uses featured lavender. In dark mode, stage cards use the charcoal surface. Branch rows are full-width pills.

The branch graph is `src/components/BranchGraph.tsx`. It sits on a dotted canvas and scrolls when the tree is wide or tall. Cards are not locked to one straight row. A parent sits beside its children, a single child is staggered above or below its parent, and several children fan out so the parent centers on them. Dragging a card moves it on the canvas. The moved position is stored in `localStorage` under `resume-morpher-graph-pos`. A click that does not drag checks that branch out.

Each branch is a rounded node card:

- Header: colored dot, kind label (Master, Role, or Job), and the job stage when the branch is a job
- Body: mono branch name, then a muted subtitle and commit count
- Name tag: a colored chip on the lower edge. Master is gold, Role is green, Job is blue
- Ports: an input port on the left when the branch has a parent, an output port on the right when it has children
- Wires: cubic curves from the parent output port to the child input port

Master dots are gold, role dots are green, job dots are blue. The checked-out card gets a stronger border and glow. The graph uses buttons on the canvas, with an SVG layer for the wires.

### Theme toggle

`src/components/ThemeToggle.tsx` is a secondary pill in the masthead. It reads `Dark mode` in light mode and `Light mode` in dark mode. `aria-pressed` is true while dark mode is on.

### Resume sheet

Opaque `#fffefb` background, ink text, 16px/1.65. No backdrop blur.

## Layout

Keep the current information architecture: masthead with the theme toggle, notices, master/fork drawers, branch graph, stage board, stage form, KPI strip, job-description panel, fit report, diff/review/export workspace. The branch graph is full width above the checkout list so the node cards and wires have room.

Desktop: two-column workspace. Under 960px: single column, stage board wraps to 3 columns. Under 640px: stacked masthead, full-width primary actions.

## Accessibility

- Body and resume text ≥ 4.5:1
- Visible `:focus-visible` ring
- Labels tied to controls
- Status never by color alone
- 44px targets on primary actions
- Reduced motion disables transitions
