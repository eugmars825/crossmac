# CrossMac Design Direction

## Design Read

> Reading this as: Windows 10/11 desktop Mac app bottle manager and `.dmg` launcher for Windows users, in a precision native-utility language, dial `ENERGY 2 / RHYTHM 2 / MOTION 2`.

## Liveliness Dials

- **ENERGY 2 (Balanced)**: Clear primary action (`Install .dmg`, `Launch`), calm charcoal/slate neutral workspace, restrained blue interactive accent only on clickable controls.
- **RHYTHM 2 (Consistent with breaks)**: Bottles view uses a compact summary header + responsive card grid; Install view uses an asymmetric 2-column split (dropzone + routing matrix); Settings view uses a clean single-column stacked list.
- **MOTION 2 (Purposeful transitions)**: Blur-fade view and modal entrances (`180-220ms`), tactile press detents (`scale(0.97-0.98)`), and progress sweep on the install button. All non-essential motion disables under `prefers-reduced-motion: reduce`.

## Identity Motif

A crisp **3px active-rail edge bar** paired with **tabular-nums metadata** (`v0.1.5 · 65 MB · 659 ms`) and **native app-window iconography** across the sidebar, bottle cards, and routing matrix. Every status badge pairs an icon with a label so state is never conveyed by color alone.

## Verified Semantic Color System (60-30-10)

All text pairings verified `>= 4.80:1` and all non-text UI boundary/focus pairings verified `>= 3.07:1` via `antislop-human/contrast-check.py`.

### Dark Mode (default for desktop utility tool)

| Token | Value | Role |
| :--- | :--- | :--- |
| `--surface-recessed` | `#0b0e14` | Sidebar rail & terminal log well |
| `--surface-base` | `#11151d` | Main window background (`titleBarOverlay` synced) |
| `--surface-elevated` | `#171c26` | Modals, inputs, active segmented pill |
| `--surface-card` | `#1a202c` | Bottle & setting cards |
| `--surface-hover` | `#232a38` | Interactive hover surface |
| `--surface-track` | `#131822` | Recessed tracks & metadata cells |
| `--text-primary` | `#f1f5f9` | Headings & primary copy (`16.69:1` on base) |
| `--text-secondary` | `#a8b5c8` | Body & secondary metadata (`7.85:1` on card) |
| `--text-muted` | `#8b9bb4` | Labels & helper text (`5.79:1` on card, `6.05:1` on elevated) |
| `--border-subtle` | `rgba(226, 232, 240, 0.10)` | Structural hairline dividers |
| `--border-strong` | `rgba(226, 232, 240, 0.22)` | Elevated sheet & hover borders |
| `--border-control` | `#5f6c82` | Interactive control edges (`>= 3.07:1` on card/elevated) |
| `--action-primary` | `#2563eb` | Primary CTA fill (`5.17:1` white text) |
| `--action-primary-hover` | `#1d4ed8` | Primary hover fill (`6.70:1` white text) |
| `--action-primary-active` | `#1e40af` | Active press & progress fill (`8.72:1` white text) |
| `--action-primary-text` | `#93c5fd` | Interactive link/undo text on soft fill (`7.75:1`) |
| `--action-primary-soft` | `rgba(59, 130, 246, 0.16)` | Soft accent wash for Undo & active icon well |
| `--action-focus-ring` | `#60a5fa` | Keyboard `:focus-visible` ring (`6.71:1` on elevated) |
| `--status-success` | `#34d399` | Ready / Native Recipe / Installed (`6.79:1` on badge bg) |
| `--status-warning` | `#fbbf24` | macOS-Only Binary / Partial / Missing tool (`7.58:1` on badge bg) |
| `--status-error` | `#f87171` | Failed inspect/install/action (`5.37:1` on badge bg) |

### Light Mode

| Token | Value | Role |
| :--- | :--- | :--- |
| `--surface-recessed` | `#edf1f7` | Sidebar rail & terminal log well |
| `--surface-base` | `#f6f8fb` | Main window background (`titleBarOverlay` synced) |
| `--surface-elevated` | `#ffffff` | Modals, inputs, active segmented pill |
| `--surface-card` | `#ffffff` | Bottle & setting cards |
| `--surface-hover` | `#eef2f7` | Interactive hover surface |
| `--surface-track` | `#e8edf5` | Recessed tracks & metadata cells |
| `--text-primary` | `#0f172a` | Headings & primary copy (`17.85:1` on card) |
| `--text-secondary` | `#3f4e63` | Body & secondary metadata (`7.20:1` on track) |
| `--text-muted` | `#4b5c73` | Labels & helper text (`5.80:1` on track, `6.82:1` on card) |
| `--border-subtle` | `rgba(15, 23, 42, 0.10)` | Structural hairline dividers |
| `--border-strong` | `rgba(15, 23, 42, 0.22)` | Elevated sheet & hover borders |
| `--border-control` | `#7a8799` | Interactive control edges (`>= 3.43:1` on base/card) |
| `--action-primary` | `#2563eb` | Primary CTA fill (`5.17:1` white text) |
| `--action-primary-hover` | `#1d4ed8` | Primary hover fill (`6.70:1` white text) |
| `--action-primary-active` | `#1e40af` | Active press & progress fill (`8.72:1` white text) |
| `--action-primary-text` | `#1d4ed8` | Interactive link/undo text on soft fill (`5.76:1`) |
| `--action-primary-soft` | `rgba(37, 99, 235, 0.11)` | Soft accent wash for Undo & active icon well |
| `--action-focus-ring` | `#1d4ed8` | Keyboard `:focus-visible` ring (`6.30:1` on base, `6.70:1` on card) |
| `--status-success` | `#047857` | Ready / Native Recipe / Installed (`4.80:1` on badge bg) |
| `--status-warning` | `#92400e` | macOS-Only Binary / Partial / Missing tool (`6.25:1` on badge bg) |
| `--status-error` | `#b91c1c` | Failed inspect/install/action (`5.54:1` on badge bg) |

## Written Decision Reasons (`R-31`)

- **Color & Accent**: Slate-tinted neutrals keep attention on installed Mac app icons and status badges; a single blue accent (`#2563eb`) marks only clickable controls and focus rings (`R-01`, `R-29`).
- **Dark Default + Light Toggle**: Desktop developer/launcher utilities commonly default to dark mode, and a working Dark/Light segmented toggle in the sidebar ensures both themes pass contrast verification (`R-21`, `R-34`).
- **Typography**: `Segoe UI Variable` / `Segoe UI` matches native Windows 10/11 chrome and stays legible at compact utility sizes; `Cascadia Code` / `Consolas` is restricted strictly to file extensions and storage paths (`R-06`).
- **Layout & Rhythm**: Bottles uses a summary bar + card grid for quick launching; Install uses an asymmetric 2-column split (action dropzone + structured routing matrix with live host checks) instead of 3 copy-paste cards; Settings uses a scannable horizontal row list (`R-05`, `R-14`).
- **Sidebar Shell**: Grouped into `Library` and `System` with a `3px` active left indicator bar and working collapse toggle (`aria-expanded`), passing the greyscale test and keeping tooltips/accessible names when collapsed.
- **Icons**: Simple 1.9px geometric SVGs directly match actions (grid for bottles, download tray for install, gear for settings, play for launch, folder for open, sliders for details, trash for remove, app-window container for Native Instant instead of a generic lightning bolt) (`R-04`).
- **Badges**: Restricted strictly to real compatibility/shortcut/tool states (`Native Recipe`, `Native Instant`, `macOS-Only Binary`, `Shortcut ready`, `Installed`, `Not found`, `Off by default`, `Enabled`), always pairing icon + label (`R-09`).
- **Optional External Runner, Guided WSM Setup & Two-Mode Switching (v1.1.0)**: Mode 2 stays dormant (`Off by default`) inside Settings as a collapsed expandable card with honest heavy-setup and multi-GB macOS image disclosure for WSM. When enabled with `Auto` or `WSM`, the recessed `#wsm-guided-panel` shows a 2x2 readiness grid (`WHPX`, `RAM`, `Disk`, `Vulkan / GPU`, collapsing to 1 column at `<= 680px`), SHA-256-verified official installer download progress CTA, and `Sync WSM Apps` action using existing semantic tokens (`>= 4.80:1`). Zero-VM apps keep the Inspector mode bar hidden until opted in; Bottle Details disables `External Runner` with a concise explanation until enabled. Inputs and selects share `--border-control` (`>= 3.07:1`) and `--action-focus-ring`; upstream GitHub links (`mxhm11cr/WSM/releases`, `darlinghq/darling`) use underlined `--action-primary-text` (`>= 5.76:1` Light, `>= 7.75:1` Dark) opened via an allowlisted IPC handler.
- **Glassmorphism Dose Cap**: `backdrop-filter: blur(...)` applies only to full-viewport overlays (`#drag-overlay` and the single open modal backdrop, never stacked on cards, nav, or sidebar) (`R-10`).
- **Shadow Elevation**: Cards carry a tight low-opacity grounding shadow; modals and floating toasts carry the deeper sheet shadow to clearly separate foreground overlays from the workspace (`R-12`).
- **Border Radius Hierarchy**: Outer panels/sheets use `16-18px`, cards use `12-14px`, buttons/inputs use `8px`, and status tags use full pills only for concise labels (`R-11`).
- **Motion**: Purposeful `180-220ms` blur-fade transitions signal view/modal swaps; active scale (`0.97-0.98`) gives tactile click confirmation; install progress fills horizontally inside the CTA using darker `--action-primary-active` so label contrast improves as it fills (`R-19`). No endless loops or decorative pulsing dots.
