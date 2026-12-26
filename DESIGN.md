# CrossMac Design Direction

## Design Read

> Reading this as: Windows 11 native glass Mac app bottle manager and `.dmg` launcher for Windows users, in a precision Fluent/Apple desktop utility language, dial `ENERGY 2 / RHYTHM 2 / MOTION 2`.

## Liveliness Dials

- **ENERGY 2 (Balanced)**: Clear primary action (`Install .dmg`, `Launch`), calm charcoal/slate neutral workspace, restrained blue interactive accent only on clickable controls.
- **RHYTHM 2 (Consistent with breaks)**: Bottles view uses a compact summary header + responsive card grid; Install view uses an asymmetric 2-column split (dropzone + routing matrix); Settings view uses a clean single-column stacked list.
- **MOTION 2 (Purposeful transitions)**: Blur-fade view and modal entrances (`180-220ms`), tactile press detents (`scale(0.97-0.98)`), and progress sweep on the install button. All non-essential motion disables under `prefers-reduced-motion: reduce`.

## Identity Motif

A crisp **3px active-rail edge bar** paired with **tabular-nums metadata** (`v0.1.5 · 65 MB · 659 ms`) and **native app-window iconography** across the sidebar, bottle cards, and routing matrix. Every status badge pairs an icon with a label so state is never conveyed by color alone.

## Verified Semantic Color System (60-30-10)

Verified across all 8 theme x material matrices (`mica`, `mica-alt`, `acrylic`, `solid` x `dark`, `light`) with 100% unobstructed live DWM `.main` (`background: transparent` on native glass) against authentic theme-matched Windows 11 DWM ranges (`#121216`–`#34343e` dark incl. warm amber `#342e28`; `#d8dee9`–`#ffffff` light) plus Solid/Win10 fallbacks (`#121215` dark / `#f3f4f6` light): all text pairings `>= 4.64:1` (double-stacked dark glass `.field-input::placeholder` / `.sysapp-meta` `4.70:1`, `.sysapp-tile:hover .sysapp-meta` `4.64:1`), blue-glass controls `>= 5.17:1` including sheen (`#ffffff` on dark sheer blue glass `>= 5.40:1`, `#122b73` on light crystal sky-sapphire glass `>= 7.25:1`, `#ffffff` on Solid `#2563eb` `5.17:1`), and non-text UI boundaries/controls `>= 3.41:1` (0 failures across all single- and double-stacked pairings).

### Dark Mode (default for desktop utility tool; Mica / Solid values)

| Token | Value | Role |
| :--- | :--- | :--- |
| `--surface-recessed` | `rgba(0, 0, 0, 0.18)` / `#0e0e11` | Ultra-sheer neutral sidebar rail (`0.28` Mica Alt, `0.14` Acrylic) & terminal log well |
| `--surface-base` | `transparent` (native glass `.main`) / `#121215` | 100% unobstructed live DWM backdrop on Win11 glass; matte fallback on Solid/Win10 |
| `--surface-elevated` | `rgba(255, 255, 255, 0.065)` / `#1c1c21` | Inputs, triggers & elevated shelves |
| `--surface-card` | `rgba(255, 255, 255, 0.045)` / `#18181c` | Ultra-sheer frosted bottle, setting & system-app cards |
| `--surface-hover` | `rgba(255, 255, 255, 0.10)` / `#25252c` | Interactive hover surface |
| `--surface-track` | `rgba(0, 0, 0, 0.22)` / `#141418` | Smoked recessed tracks, toggles & metadata cells |
| `--surface-pill-active` | `rgba(255, 255, 255, 0.13)` / `#2a2a32` | Frosted active segmented pills & active nav item |
| `--surface-popover` | `rgba(20, 20, 24, 0.84)` / `#1a1a1f` | Frosted smoked glass menus, modal sheets, toasts & error panels |
| `--glass-edge-highlight` | `rgba(255, 255, 255, 0.09)` / `transparent` | 1px top specular catchlight (`inset 0 1px 0`) |
| `--text-primary` | `#f4f4f6` | Headings & primary copy |
| `--text-secondary` | `#d2d2dc` / `#bcbcc8` | Body, metadata, hovered `.sysapp-meta` & unchecked toggle thumb |
| `--text-muted` | `#c2c2ce` / `#9e9eac` | Labels & helper text |
| `--border-subtle` | `rgba(255, 255, 255, 0.09)` | Razor-thin structural hairline dividers |
| `--border-strong` | `rgba(255, 255, 255, 0.18)` | Frosted pill, elevated sheet & hover borders |
| `--border-control` | `rgba(255, 255, 255, 0.46)` / `#7a7a8a` | Interactive control edges (`>= 3.43:1`) |
| `--action-primary` | `#2563eb` | Brand hue / active-rail indicator |
| `--action-glass-bg` | `rgba(59, 130, 246, 0.34)` / `#2563eb` | Sheer translucent blue-glass CTA, checked switch/checkbox & progress fill (`>= 5.40:1` glass / `5.17:1` solid) |
| `--action-glass-hover` | `rgba(59, 130, 246, 0.44)` / `#1d4ed8` | Blue-glass hover fill |
| `--action-glass-active` | `rgba(59, 130, 246, 0.54)` / `#1e40af` | Blue-glass press fill |
| `--action-glass-fill` | `rgba(37, 99, 235, 0.58)` / `#1e40af` | Progress-fill sweep inside `.btn-progress` |
| `--action-glass-fg` | `#ffffff` | Foreground text/checkmarks on blue-glass surfaces |
| `--action-glass-thumb-bg` | `#ffffff` | Checked toggle thumb fill |
| `--action-glass-border` | `rgba(147, 197, 253, 0.56)` / `#2563eb` | Luminous hairline blue-glass button rim |
| `--action-glass-control-border` | `rgba(147, 197, 253, 0.68)` / `#60a5fa` | Checked switch/checkbox & button hover rim |
| `--action-glass-highlight` | `rgba(255, 255, 255, 0.30)` / `transparent` | 1px top specular catchlight on blue glass |
| `--action-glass-soft-bg` | `rgba(59, 130, 246, 0.18)` / `rgba(59, 130, 246, 0.16)` | Soft blue-glass wash for selected options, Undo & accent icon wells |
| `--action-glass-soft-border` | `rgba(147, 197, 253, 0.32)` / `rgba(59, 130, 246, 0.28)` | Soft blue-glass hairline border |
| `--action-primary-text` | `#93c5fd` | Interactive link/undo text on soft blue glass |
| `--action-focus-ring` | `#60a5fa` | Keyboard `:focus-visible` ring |
| `--status-success` | `#6ee7b7` | Ready / Native Recipe / Installed (tinted glass rim `--status-success-border`) |
| `--status-warning` | `#fcd34d` | macOS-Only Binary / Partial / Missing tool (tinted glass rim `--status-warning-border`) |
| `--status-error` | `#fca5a5` | Layered error text/border on `--status-error-bg` + `--surface-popover` |
| `--scrollbar-thumb` | `rgba(255, 255, 255, 0.20)` | Translucent pill scrollbar thumb (`0.36` hover / `0.52` active) |

### Light Mode (Mica / Solid values)

| Token | Value | Role |
| :--- | :--- | :--- |
| `--surface-recessed` | `rgba(255, 255, 255, 0.28)` / `#eaecf0` | Sheer sidebar rail (`0.34` Mica Alt, `0.22` Acrylic) & terminal log well |
| `--surface-base` | `transparent` (native glass `.main`) / `#f3f4f6` | 100% unobstructed live DWM backdrop on Win11 glass; matte fallback on Solid/Win10 |
| `--surface-elevated` | `rgba(255, 255, 255, 0.62)` / `#ffffff` | Inputs, triggers & elevated shelves |
| `--surface-card` | `rgba(255, 255, 255, 0.54)` / `#ffffff` | Sheer frosted bottle, setting & system-app cards |
| `--surface-hover` | `rgba(255, 255, 255, 0.78)` / `#eef0f4` | Interactive hover surface |
| `--surface-track` | `rgba(15, 23, 42, 0.055)` / `#e8eaef` | Recessed tracks, toggles & metadata cells |
| `--surface-pill-active` | `rgba(255, 255, 255, 0.86)` / `#ffffff` | Frosted active segmented pills & active nav item |
| `--surface-popover` | `rgba(252, 252, 254, 0.88)` / `#ffffff` | Frosted glass menus, modal sheets, toasts & error panels |
| `--glass-edge-highlight` | `rgba(255, 255, 255, 0.72)` / `transparent` | 1px top specular catchlight (`inset 0 1px 0`) |
| `--text-primary` | `#111216` | Headings & primary copy |
| `--text-secondary` | `#3c404a` | Body, metadata & unchecked toggle thumb |
| `--text-muted` | `#4c515c` | Labels & helper text |
| `--border-subtle` | `rgba(17, 18, 22, 0.09)` | Structural hairline dividers |
| `--border-strong` | `rgba(17, 18, 22, 0.18)` | Frosted pill, elevated sheet & hover borders |
| `--border-control` | `rgba(17, 18, 22, 0.54)` / `#6a707c` | Interactive control edges (`>= 3.43:1`) |
| `--action-primary` | `#2563eb` | Brand hue / active-rail indicator |
| `--action-glass-bg` | `rgba(37, 99, 235, 0.20)` / `#2563eb` | Crystal sky-sapphire glass CTA, checked switch/checkbox & progress fill (`>= 7.25:1` glass / `5.17:1` solid) |
| `--action-glass-hover` | `rgba(37, 99, 235, 0.28)` / `#1d4ed8` | Blue-glass hover fill |
| `--action-glass-active` | `rgba(37, 99, 235, 0.36)` / `#1e40af` | Blue-glass press fill |
| `--action-glass-fill` | `rgba(37, 99, 235, 0.34)` / `#1e40af` | Progress-fill sweep inside `.btn-progress` |
| `--action-glass-fg` | `#122b73` / `#ffffff` | Deep sapphire foreground on Light glass; `#ffffff` on Solid |
| `--action-glass-thumb-bg` | `#183eae` / `#ffffff` | Cobalt checked toggle thumb on Light glass (`>= 5.17:1`); `#ffffff` on Solid |
| `--action-glass-border` | `rgba(29, 78, 216, 0.72)` / `#2563eb` | Crisp blue-glass button rim |
| `--action-glass-control-border` | `rgba(29, 78, 216, 0.78)` / `#2563eb` | Checked switch/checkbox & button hover rim |
| `--action-glass-highlight` | `rgba(255, 255, 255, 0.80)` / `transparent` | 1px top specular catchlight on blue glass |
| `--action-glass-soft-bg` | `rgba(37, 99, 235, 0.12)` / `rgba(37, 99, 235, 0.11)` | Soft blue-glass wash for selected options, Undo & accent icon wells |
| `--action-glass-soft-border` | `rgba(37, 99, 235, 0.28)` / `rgba(37, 99, 235, 0.22)` | Soft blue-glass hairline border |
| `--action-primary-text` | `#183aa2` | Interactive link/undo text |
| `--action-focus-ring` | `#1d4ed8` | Keyboard `:focus-visible` ring |
| `--status-success` | `#065f46` | Ready / Native Recipe / Installed (tinted glass rim `--status-success-border`) |
| `--status-warning` | `#92400e` | macOS-Only Binary / Partial / Missing tool (tinted glass rim `--status-warning-border`) |
| `--status-error` | `#991b1b` | Layered error text/border on `--status-error-bg` + `--surface-popover` |
| `--scrollbar-thumb` | `rgba(17, 18, 22, 0.20)` | Translucent pill scrollbar thumb (`0.36` hover / `0.52` active) |

## Written Decision Reasons (`R-31`)

- **Color & Accent**: Pure achromatic neutral smoked-glass surfaces let real Windows 11 DWM desktop warmth show through cards and tracks, keeping attention on installed Mac app icons and status badges; a single blue accent (`#2563eb` family) marks only clickable controls, sheer blue-glass accents, and focus rings (`R-01`, `R-29`).
- **Dark Default + Light Toggle**: Desktop developer/launcher utilities commonly default to dark mode, and a working Dark/Light segmented toggle in the sidebar ensures both themes pass contrast verification (`R-21`, `R-34`).
- **Typography**: `Segoe UI Variable` / `Segoe UI` matches native Windows 10/11 chrome and stays legible at compact utility sizes; `Cascadia Code` / `Consolas` is restricted strictly to file extensions and storage paths (`R-06`).
- **Layout & Rhythm**: Bottles uses a summary bar + card grid for quick launching; Install uses an asymmetric 2-column split (action dropzone + structured routing matrix with live host checks) instead of 3 copy-paste cards; Settings uses a scannable horizontal row list (`R-05`, `R-14`).
- **Sidebar Shell**: Grouped into `Library` and `System` with a `3px` active left indicator bar and working collapse toggle (`aria-expanded`), passing the greyscale test and keeping tooltips/accessible names when collapsed.
- **Icons**: Simple 1.9px geometric SVGs directly match actions (grid for bottles, download tray for install, gear for settings, play for launch, folder for open, sliders for details, trash for remove, app-window container for Native Instant instead of a generic lightning bolt) (`R-04`).
- **Badges**: Restricted strictly to real compatibility/shortcut/tool states (`Native Recipe`, `Native Instant`, `macOS-Only Binary`, `Shortcut ready`, `Installed`, `Not found`, `Off by default`, `Enabled`), always pairing icon + label (`R-09`).
- **Optional Built-in macOS Engine (Mode 2) & Runtime Controls (v1.1.0)**: Mode 2 stays dormant (`Off by default`) inside Settings so Zero-VM remains primary. When enabled with `Auto` or `Built-in macOS Engine`, `#wsm-guided-panel` shows a 2x2 readiness grid (`WHPX`, `RAM`, `Disk`, `Vulkan / GPU`), portable engine install/update progress button (`~122 MB`, no separate app required), `#wsm-provision-panel` (when extracted but unprovisioned, gated on explicit Apple SLA acceptance), and `#wsm-control-panel` (when provisioned) for VM lifecycle (`Start VM`, `Pause`, `Stop`, `Open Mac Desktop`), Mac Mode toggle, and vCPU/RAM/Graphics tuning (`<= 680px` collapses grids to 1 column), plus the Apple macOS SLA link. Zero-VM apps keep the Inspector mode bar hidden until opted in; all text/UI tokens meet WCAG AA (`minText = 4.64:1` double-stacked dark glass, blue-glass `>= 5.17:1` incl. sheen, `minUI = 3.41:1` across authentic Win11 DWM ranges `#121216`–`#34343e` dark & `#d8dee9`–`#ffffff` light plus Solid/Win10 fallbacks).
- **Unified Sheer Glass Controls & Blue-Glass Accents**: Zero native `<select>` elements or unstyled OS checkboxes remain. All 7 dropdown triggers share one dynamically mounted `.glass-menu` listbox factory (with viewport-safe auto-flip/clamping, full keyboard navigation skipping `aria-disabled="true"` options, and animated checkmarks); all 8 boolean switches use `.toggle-switch` (`role="switch"`); both legal consent fields use `.consent-check` with unobstructed adjacent links; active segmented pills & active nav use frosted `--surface-pill-active` over smoked `--surface-track`; and all blue accents (`.btn-primary`, checked `.toggle-track` & `.consent-box`, `.btn-progress .btn-fill`, `.wsm-prov-fill`, `.toast .undo-btn`, `.skip-link`, selected `.glass-option`, accent icon wells) plus tinted status badges use sheer translucent `--action-glass-*` and `--status-*-border` glass optics (`rgba(59,130,246, 0.30..0.36)` + `#ffffff` dark; `rgba(37,99,235, 0.18..0.22)` + `#122b73` / `#183eae` light), flattening cleanly to matte `#2563eb` + `#ffffff` under `data-material="solid"` (`R-10`, `R-11`, `R-32`, `R-34`).
- **Glassmorphism Dose Cap**: Windows 11 DWM supplies window-level Mica / Mica Alt / Acrylic glass behind ultra-sheer achromatic panes; CSS `backdrop-filter` is restricted strictly to floating overlays sitting over scrolled content (`.glass-menu`, `.toast`, `#drag-overlay`, `.inspector-overlay`, `.inspector-sheet`), never stacked on cards, nav, or sidebar, and completely cleared under `data-material="solid"` (`R-10`).
- **Shadow Elevation & Specular Edge**: All elevated surfaces (`.bottle-card`, `.setting-card`, `.routing-panel`, `.sysapps-shelf`, `.sysapp-tile`, `.empty-drop`, `.install-hero`, `.state-panel`, `.no-match-state`) carry a consistent `inset 0 1px 0 var(--glass-edge-highlight), var(--shadow-card)` depth treatment; modals, menus, and toasts use `--surface-popover` + `--shadow-sheet` (`R-12`).
- **Border Radius Hierarchy (6-tier tokens)**: `--radius-xs` (`6px`) for inline chips/segments/swatches/checkboxes, `--radius-sm` (`8px`) for buttons/inputs/triggers/options/cells, `--radius-md` (`12px`) for cards/tiles/menus/toasts/sub-panels, `--radius-lg` (`16px`) for shelves/routing panels, `--radius-xl` (`18px`) for modal sheets/dropzones, and `--radius-pill` (`999px`) for status badges/tracks/scrollbars (`R-11`).
- **Motion**: Purposeful `180-220ms` blur-fade transitions signal view/modal/menu swaps; post-paint `data-motion-ready="true"` smoothly cross-fades all surfaces on theme/material change without startup flash; active scale (`0.94-0.98`) gives tactile click confirmation; install progress fills horizontally inside the CTA using darker `--action-glass-fill` so label contrast improves as it fills (`R-19`). All non-essential motion disables under `prefers-reduced-motion: reduce`.
