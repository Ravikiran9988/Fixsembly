---
name: Fixsembly
description: Self-healing multi-agent Python engineering platform built as a Dark-Field Assay Plate.
colors:
  electric-indigo: "#6366f1"
  electric-indigo-deep: "#4f46e5"
  electric-indigo-soft: "#818cf8"
  electric-indigo-tint: "#a5b4fc"
  electric-indigo-ink: "#4338ca"
  architect-cyan: "#38bdf8"
  architect-cyan-deep: "#0ea5e9"
  pytest-emerald: "#10b981"
  pytest-emerald-deep: "#059669"
  pytest-emerald-bright: "#34d399"
  assertion-rose: "#f43f5e"
  assertion-rose-deep: "#e11d48"
  assertion-rose-bright: "#fb7185"
  audit-amber: "#f59e0b"
  audit-amber-bright: "#fbbf24"
  obsidian-ground: "#090d16"
  condenser-chrome: "#0b111e"
  assay-plate: "#0f172a"
  condenser-well: "#151f32"
  reticle-border: "#1e293b"
  slate-control-border: "#334155"
  dark-ink-primary: "#f8fafc"
  dark-ink-secondary: "#cbd5e1"
  dark-ink-muted: "#94a3b8"
  lab-ground: "#f4f6fa"
  lab-surface: "#ffffff"
  lab-well: "#eef2f7"
  lab-subplate: "#f8fafc"
  lab-hairline: "#e2e8f0"
  lab-control-border: "#cbd5e1"
  lab-ink-muted: "#475569"
  lab-ink-primary: "#0f172a"
typography:
  display:
    fontFamily: "Archivo, Schibsted Grotesk, system-ui, sans-serif"
    fontSize: "3.5rem"
    fontWeight: 800
    lineHeight: 1.02
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Archivo, Schibsted Grotesk, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Archivo, Schibsted Grotesk, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 700
    lineHeight: 1.35
    letterSpacing: "-0.015em"
  body:
    fontFamily: "Schibsted Grotesk, system-ui, -apple-system, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.625
    letterSpacing: "0em"
  label:
    fontFamily: "JetBrains Mono, Consolas, monospace"
    fontSize: "0.6875rem"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "0.05em"
rounded:
  track: "3px"
  xs: "4px"
  sm: "6px"
  md: "8px"
  full: "9999px"
spacing:
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "20px"
  xl: "24px"
  2xl: "32px"
  3xl: "48px"
components:
  button-primary:
    backgroundColor: "{colors.electric-indigo-deep}"
    textColor: "{colors.lab-surface}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "10px 20px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.electric-indigo}"
  button-secondary:
    backgroundColor: "{colors.assay-plate}"
    textColor: "{colors.dark-ink-secondary}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "6px 12px"
    height: "38px"
  button-verify:
    backgroundColor: "{colors.pytest-emerald-deep}"
    textColor: "{colors.lab-surface}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "8px 16px"
    height: "40px"
  button-danger:
    backgroundColor: "{colors.obsidian-ground}"
    textColor: "{colors.assertion-rose-bright}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "8px 14px"
    height: "40px"
  input-text:
    backgroundColor: "{colors.assay-plate}"
    textColor: "{colors.dark-ink-primary}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "10px 14px"
    height: "44px"
  chip-status:
    backgroundColor: "{colors.assay-plate}"
    textColor: "{colors.pytest-emerald-bright}"
    typography: "{typography.label}"
    rounded: "{rounded.xs}"
    padding: "2px 8px"
  card-compartment:
    backgroundColor: "{colors.assay-plate}"
    textColor: "{colors.dark-ink-primary}"
    rounded: "{rounded.md}"
    padding: "20px"
  assay-well:
    backgroundColor: "{colors.assay-plate}"
    textColor: "{colors.dark-ink-primary}"
    rounded: "{rounded.md}"
    padding: "16px"
    height: "144px"
  nav-top:
    backgroundColor: "{colors.condenser-chrome}"
    textColor: "{colors.dark-ink-secondary}"
    height: "56px"
    padding: "0 24px"
---

# Design System: Fixsembly

## Overview

**Creative North Star: "The Dark-Field Assay Plate"**

Fixsembly is designed as an observational scientific verification plate rather than a marketing showcase. Every surface behaves like a precision dark-field microscope slide where failing assertions, read-only Architect traces, immutable Coder patches, and OS subprocess Pytest exit codes sit inside calibrated hairline-divided compartments. The default dark-field ground sets deep obsidian contrast so semantic stage telemetry registers immediately without decorative clutter, paired with a high-contrast daylight laboratory counterpart toggled from the header.

The aesthetic rejects generic SaaS ornamentation: there is zero gradient hero typography, zero frosted-glass `backdrop-filter` blur, zero floating card stacks with heavy ambient drop shadows, and zero promotional eyebrow pills above primary headlines. Information density stays crisp and tabular across both public entry (`/`) and operational views (`/overview`, `/repair/new`, `/repair/:runId`, `/history`, `/health`, `/docs`), relying on tonal surface steps, 1px hairline grids, and monospace execution readouts.

**Key Characteristics:**
- Hairline-bounded compartments (`1px` borders and shared grid dividers) replacing floating shadow cards
- Dual-polarity precision: Dark-Field primary (`#090d16` ground / `#0f172a` plates) with Daylight Laboratory counterpart (`#f4f6fa` ground / `#ffffff` plates)
- Strict semantic color isolation: Indigo (`#6366f1`) for primary action & Coder locks, Cyan (`#38bdf8`) for Architect traces, Emerald (`#10b981`) for Exit Code 0 clearance, Rose (`#f43f5e`) for failing assertions, and Amber (`#f59e0b`) for verification warnings
- Self-hosted type triad (`Archivo` display, `Schibsted Grotesk` UI, `JetBrains Mono` telemetry) with `tabular-nums` alignment on counts, durations, and iteration indices
- Optical dark-field condenser spotlight (`radial-gradient`) with subtle dashed SVG reticle alignment behind the 4-well specimen matrix

## Colors

Fixsembly pairs a dark-field obsidian neutral hierarchy (with a crisp daylight laboratory inversion) against one primary brand indigo and four non-overlapping semantic execution signals.

### Primary
- **Electric Indigo** (`#6366f1`): Primary dark-mode accent (`--fx-accent`), keyboard focus rings, Coder Agent lock borders, active stage indicators, range slider thumbs, and the tripartite core ring.
- **Electric Indigo Deep** (`#4f46e5`): Primary CTA fill (`Launch Studio`, `Sign In`, `New Repair Run`, active filter chips), light-mode `--fx-accent`, light-mode range thumbs, and active light-mode link emphasis.
- **Electric Indigo Soft / Tint / Ink** (`#818cf8` / `#a5b4fc` / `#4338ca`): Highlighted headline span (`One Verified Fix.`), run ID identifiers, and badge text tuned per theme polarity (`#a5b4fc` on dark translucent wells, `#4338ca` on light).

### Secondary
- **Architect Cyan** (`#38bdf8` / `#0ea5e9`): Dedicated exclusively to the read-only Architect Agent—Well A2 border highlights, Sidebar `Architect · Plan` indicator, terminal `rootdir` / session headers, and the top facet of `FixsemblyIcon`.
- **Pytest Emerald** (`#10b981` / `#059669` / `#34d399`): Dedicated to execution truth clearance (`Exit Code 0`, `PASSED` lines, Well B2 clearance, `Engine Online` pill, `Reviewer` audit approval, and verified `.zip` download actions).
- **Assertion Rose** (`#f43f5e` / `#e11d48` / `#fb7185`): Dedicated to failing assertions (`EXIT 1`, Well A1 failures, `FAILED` / `AssertionError` terminal lines, deleted diff lines, `Cancel Run`, and unreachable engine alerts).
- **Audit Amber** (`#f59e0b` / `#fbbf24`): Reserved for `Pytest · Verify` sidebar indicator, `Mean Duration` telemetry dot, `stalled` / `reviewer_rejected` / `partially_repaired` warning states, terminal warnings, and the dark-mode sun icon.

### Neutral
- **Obsidian Ground** (`#090d16`): Primary dark canvas (`--fx-ground`, `slate-950` override), terminal viewport fill, modal/form input recesses, and scrollbar tracks.
- **Condenser Chrome** (`#0b111e`): Sticky header, workspace sidebar, table headers (`thead`), inspection right column, landing footer, and outer perimeter of `.dark-field-condenser`.
- **Assay Plate** (`#0f172a`): Primary elevated dark compartment surface (`--fx-surface`) for cards, 4-well buttons, `AgentStepper`, `ReviewAudit`, modals, and toast notifications.
- **Condenser Well** (`#151f32`): Optical dark-field spotlight center (`--fx-well`, `slate-850`) behind the 4-well specimen matrix.
- **Reticle & Control Borders** (`#1e293b` / `#334155`): `1px` compartment hairlines and grid dividers (`#1e293b`), stepped up to `#334155` for dark-mode form inputs and secondary button strokes.
- **Dark-Field Ink Scale** (`#f8fafc` / `#cbd5e1` / `#94a3b8`): High-contrast headings (`#f8fafc`), readable body copy (`#cbd5e1`), and muted mono coordinates/sublabels (`#94a3b8`).
- **Daylight Laboratory Counterpart** (`#f4f6fa` ground / `#ffffff` surface / `#f8fafc` subplate / `#eef2f7` well / `#e2e8f0` hairline / `#cbd5e1` control border / `#0f172a` primary ink / `#475569` muted ink): High-contrast clinical light mode toggled via `html.dark` vs `html.light`, supporting `?theme=light` / `?theme=dark` query preview without altering `localStorage` persistence (`fixsembly_theme`).

### Named Rules
**The Execution Signal Rule.** Semantic hues never decorate chrome or marketing prose; Cyan (`#38bdf8`), Indigo (`#6366f1`), Emerald (`#10b981`), Rose (`#f43f5e`), and Amber (`#f59e0b`) appear strictly to identify an agent boundary or a verified execution state.
**The No-Gradient-Text Rule.** Display and headline typography always renders in solid high-contrast ink or solid primary indigo (`#4f46e5` light / `#818cf8` dark)—never gradient-clipped text. SVG gradients belong strictly inside the tripartite `FixsemblyIcon` mark.

## Typography

**Display Font:** Archivo (with `Schibsted Grotesk, system-ui, sans-serif` fallback)
**Body Font:** Schibsted Grotesk (with `system-ui, -apple-system, sans-serif` fallback)
**Label/Mono Font:** JetBrains Mono (with `Consolas, monospace` fallback)

**Character:** Self-hosted Latin and Latin-ext `.woff2` fonts establish an engineered industrial voice: tightly tracked geometric `Archivo` headings convey authoritative weight, `Schibsted Grotesk` keeps dense UI labels legible at `12px`–`15px`, and `JetBrains Mono` gives Pytest output, file paths, and well coordinates crisp monospace parity.

### Hierarchy
- **Display** (`Archivo`, weight `800`, `2.25rem`–`3.5rem` / `36px`–`56px`, line-height `1.02`, letter-spacing `-0.03em`): Landing hero headline (`Three Agents. One Verified Fix.`).
- **Headline** (`Archivo`, weight `700`, `1.25rem`–`1.875rem` / `20px`–`30px`, line-height `1.25`, letter-spacing `-0.025em`): Landing section titles, page headers (`Overview`, `NewRepair`, `History`, `Health`, `Docs`), and `24px` `Health` status readouts (`Engine Status`, `Database`).
- **Title** (`Archivo` or `Schibsted Grotesk`, weight `700`, `0.875rem`–`1.25rem` / `14px`–`20px`, line-height `1.35`, letter-spacing `-0.015em`): Compartment headers (`Self-Healing Pipeline Stages`, `Recent Repair Executions`, `Repair Studio`), pipeline step headings, and modal titles.
- **Body** (`Schibsted Grotesk`, weight `400`–`500`, `0.75rem`–`1rem` / `12px`–`16px`, line-height `1.625`–`1.7`): Operational guidance (`max-w-[54ch]` on hero subcopy, `max-w-[65ch]` on `Docs` long-form prose), table cells, and form controls.
- **Label** (`JetBrains Mono`, weight `600`, `0.625rem`–`0.75rem` / `10px`–`12px`, line-height `1.4`, letter-spacing `0.05em`, uppercase for coordinates/table headers/badges; `1.125rem` / `18px` `tabular-nums` for `StatCard` inline metric values): Specimen coordinates (`WELL A1 · BASELINE`), status badges (`EXIT 0`, `APPROVED`), compact `Overview` telemetry values, table column headers, terminal logs, and code diffs.

### Named Rules
**The Tabular Instrument Rule.** Every numeric counter, run ID prefix, duration, iteration ratio (`1 / 5`), and diff addition/deletion count applies `font-variant-numeric: tabular-nums` so streaming SSE updates never shift column alignment.

## Layout

Fixsembly separates its public entry matrix from the operational workspace shell while preserving the same 1px hairline compartment discipline across breakpoints (`640px`, `768px`, `1024px`, `1280px`) on a `4px` spacing unit (`8px`, `12px`, `16px`, `20px`, `24px`, `32px`, `48px`).

- **Public Entry Frame (`/`)**: Full-bleed horizontal section rules (`1px` `border-b`) wrap a `max-w-7xl` (`1280px`) container bounded on the left and right by continuous `border-x` hairlines.
  - First viewport splits `12` columns at `1024px` (`lg:grid-cols-12`): `6` columns for the headline + guest/demo dispatch console (`24px`–`48px` padding) and `6` columns for the 2×2 specimen matrix (`grid-cols-1 sm:grid-cols-2`, `14px` gap) inside the condenser spotlight.
  - Below the fold, the Inspection Bay splits `7 / 5` columns (`calculator.py` diff left, subprocess Pytest log right), followed by a 4-column sequential pipeline ledger (`lg:grid-cols-4` with `divide-x`) and a `5 / 7` policy specification grid.
- **Workspace Shell (Authenticated or Guest routes)**: Sticky `56px` (`h-14`) top `Navbar` above a flex row with a fixed `240px` (`w-60`) left `Sidebar` on `md:` (`>=768px`) and above, collapsing to a `288px` (`max-w-[85vw]`) slide-over drawer on mobile. Main viewport pads `16px` / `24px` / `32px` (`p-4 sm:p-6 lg:p-8`), constraining data-heavy views (`Overview`, `RepairStudio`, `History`) to `max-w-6xl` (`1152px`), the unified repair launcher (`NewRepair`) to `max-w-4xl` (`896px`), and diagnostic/reading views (`Health`, `Docs`) to `max-w-3xl` (`768px`) with `24px` vertical spacing (`space-y-6`).

## Elevation & Depth

Fixsembly is **flat-by-default**: in-flow containers sit on the same plane and establish hierarchy through tonal stepping (`#090d16` -> `#0b111e` -> `#0f172a` -> `#151f32` in dark mode; `#f4f6fa` -> `#f8fafc` -> `#ffffff` -> `#eef2f7` in light mode) bounded by `1px` structural hairlines (`#1e293b` dark / `#e2e8f0` light) and shared `divide-x` / `divide-y` rules. There is zero `backdrop-filter` glass blur anywhere in the system.

### Shadow Vocabulary
- **Modal Portal** (`box-shadow: 0 25px 50px -12px rgb(0 0 0 / 0.25)`): Applied exclusively to the centered `AuthModal` dialog over a flat `75%` dark backdrop (`bg-slate-950/75`).
- **Transient Toast** (`box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)`): Applied exclusively to fixed bottom-right `ToastProvider` status alerts (`z-50`).
- **Range Thumb Tactile Lift** (`box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3)`): Applied to the `18px` thumb of `.fx-range` in `NewRepair`.
- **Active Stage & Focus Rings** (`0 0 0 2px` solid `#6366f1` with `2px` ground offset on `:focus-visible`; `0 0 0 2px rgba(99, 102, 241, 0.2)` on running `AgentStepper` stages): Highlights active keyboard focus and live execution state without vertical lift.

### Named Rules
**The Flat-By-Default Rule.** In-flow cards, wells, tables, and terminals carry zero drop shadow; depth is communicated strictly through surface value stepping and 1px hairline boundaries.
**The Condenser Spotlight Rule.** Subtle radial luminescence (`.dark-field-condenser`: `#151f32` center to `#0b111e` edge in dark mode; `#e2e8f0` to `#eef2f7` in light mode) belongs only behind the 4-well specimen matrix, reinforced by non-interactive `1px` dashed SVG reticle lines.

## Shapes

The geometry is crisp and rectilinear, calibrated for technical instruments rather than playful consumer cards:

- **Outer Compartments & Panels** (`8px` / `rounded-lg`): Specimen well buttons, `AgentStepper`, `ReviewAudit`, `MonacoDiff`, `Terminal`, `Overview` metric strips, tables, modals, and toasts.
- **Interactive Controls & Inner Code Wells** (`6px` / `rounded-md`): Primary/secondary buttons, text inputs, segmented tab switches, nav items, header status pills, and nested code/audit boxes.
- **Inline Tags & File Chips** (`4px` / `rounded`): Run status badges, well status badges, `Guest` tags, target file chips, and stepper icon tiles.
- **Tracks & Scrollbars** (`3px`): `.fx-range` track (`6px` tall) and `6px` custom scrollbar thumbs.
- **Status Signals & Slider Thumb** (`9999px` / `rounded-full`): `6px`–`10px` semantic indicator dots and the `18px` range slider thumb.
- **Brand Mark Geometry**: `FixsemblyIcon` renders an octagonal/hexagonal dashed outer frame (`48×48` viewBox) enclosing three asymmetric angular facets (Architect cyan, Coder indigo, Reviewer emerald) converging on a circular verified core (`r="5"` stroke `#6366f1`, inner `r="2.5"` fill `#10b981`). `FixsemblyLoader` rotates the mark continuously over a `3s linear infinite` cycle (`[animation:spin_3s_linear_infinite]`).

## Components

### Buttons
Crisp rectangular triggers with explicit minimum heights (`36px`–`46px`), instant color transitions (`150ms`), and zero floating lift on hover.
- **Shape:** Gently squared corners (`6px` radius / `rounded-md`), `1px` border on non-solid variants.
- **Primary:** Solid `#4f46e5` background with `#ffffff` `600` weight text; `44px` min-height (`10px 20px` padding, `14px` text) in hero/form CTAs, `36px`–`38px` (`12px` text) in top header and toolbar actions.
- **Hover / Focus:** Primary shifts to `#6366f1`; keyboard `:focus-visible` draws a `2px` `#6366f1` ring with `2px` ground offset (`#ffffff` light / `#090d16` dark).
- **Secondary / Verification / Danger:** Secondary uses `#ffffff` (light) or `#0f172a` (dark) with `1px` `#cbd5e1` / `#334155` stroke (`38px`–`44px` height). Verification actions use solid `#059669` (`hover: #10b981`) for downloads/demo runs or `10%` translucent emerald fill with `45%` border on the landing secondary CTA. Cancel/danger actions use `10%` translucent rose fill (`#f43f5e` border at `35%`).

### Chips
Compact monospace telemetry pills pairing a `6px` circular signal dot with uppercase status text.
- **Style:** `4px` radius (`rounded`) inside tables/cards or `6px` (`rounded-md`) in headers, `1px` border at `30%`–`35%` semantic hue opacity, `10%` tinted semantic background, `10px`–`11px` `JetBrains Mono` `600` uppercase text (`padding: 2px 8px` or `4px 10px`).
- **State:** `pass` (emerald), `fail` (rose), `warn` (amber), `active` (indigo with pulsing dot), `neutral` (slate); filter chips in `History` toggle between solid `#4f46e5` selected and surface-bordered unselected.

### Cards / Containers
Compartmentalized surfaces bounded by `1px` structural borders rather than elevation shadows.
- **Corner Style:** `8px` (`rounded-lg`).
- **Background:** `#ffffff` (light) / `#0f172a` (dark), with `#f8fafc` / `#0b111e` header bands and `#f8fafc` / `#090d16` recessed inner data blocks.
- **Shadow Strategy:** None in flow (per The Flat-By-Default Rule); `StatCard` metrics share a single outer `rounded-lg border` split by `divide-x` / `divide-y` hairlines into compact inline cells (`14px 16px` padding, left `8px` dot + uppercase `11px` mono label + truncated subtext, right-aligned `18px` `JetBrains Mono` `600` `tabular-nums` value), and `NewRepair` consolidates its Built-in Benchmark, `.zip` Dropzone, Iteration Slider, and Launch Action Bar inside one unified `rounded-lg border divide-y` compartment plate.
- **Border:** `1px solid #e2e8f0` (light) / `#1e293b` (dark).
- **Internal Padding:** `14px 16px` (`px-4 py-3.5`) for compact `StatCard` telemetry cells; `16px`–`24px` (`p-4` / `p-5` / `p-6`) for workspace compartment plates and `NewRepair` sections; `24px`–`48px` (`p-6`–`p-12`) for landing section compartments.

### Inputs / Fields
Recessed dark-field or crisp light-slate text wells paired with a custom-styled range slider.
- **Style:** `6px` radius (`rounded-md`), `1px` border (`#cbd5e1` light / `#334155` dark), `#f8fafc` (light) or `#090d16` / `#0f172a` (dark) background, `14px` text (`11px` mono in terminal filter), `caret-color: var(--fx-accent)`. `.fx-range` uses a `6px` track (`#cbd5e1` / `#1e293b`, `3px` radius) and `18px` circular indigo thumb.
- **Focus:** `2px` `#6366f1` focus-visible ring with `2px` offset against ground.
- **Error / Disabled:** Validation errors surface in a `rounded-lg` `10%` rose banner (`role="alert"`) above the form rather than altering input chrome; disabled inputs drop to `opacity-70`.

### Navigation
Dual-context navigation pairing a compact sticky top bar with a fixed desktop workspace rail.
- **Top Header (`Navbar.jsx`):** `56px` height (`h-14`), `#ffffff` (light) / `#0b111e` (dark), `1px` bottom border, containing `FixsemblyWordmark`, `12px` `Schibsted Grotesk` horizontal route links on public landing (`#4f46e5` / `#818cf8` active), live `Engine Online/Offline` status pill, `36×36px` theme toggle button, and `Sign In` CTA or `Guest` / User badge.
- **Workspace Sidebar (`Sidebar.jsx`):** `240px` (`w-60`) desktop rail (`#ffffff` / `#0b111e`, `1px` right border) with `6px` rounded nav items (`bg-brand-600/10 border-brand-500/35` active), an embedded `Verification Loop` summary compartment, and a `LangGraph v1.2 · Guarded` footer; collapses into a `288px` slide-over drawer below `768px`.

### Signature Assay & Telemetry Components
- **4-Well Specimen Matrix (`Landing.jsx`):** Four `144px`-min-height clickable `<button>` wells (`WELL A1 · BASELINE`, `WELL A2 · ARCHITECT`, `WELL B1 · CODER`, `WELL B2 · PYTEST`) arranged 2×2 over `.dark-field-condenser`. Selecting a well triggers an `180ms cubic-bezier(0.16, 1, 0.3, 1)` border/tint transition (`well-focus-ring`) and updates the live Inspection Bay diff and Pytest log directly underneath.
- **5-Stage Agent Stepper (`AgentStepper.jsx`):** Five equal-width stage cells (`lg:grid-cols-5`) tracking `Baseline Pytest`, `Architect Agent`, `Coder Agent`, `Pytest Verification`, and `Reviewer Agent` with `Stage 01`–`05` mono tags, `28×28px` status icon tiles, and live state footers.
- **Pytest Truth Terminal (`Terminal.jsx`):** Always dark-field (`#090d16` log body) `420px`-tall viewport with a theme-aware top toolbar (search filter input, auto-scroll toggle, clipboard copy) and semantic line coloring (`emerald-400` pass, `rose-400` fail, `sky-400` session start, `amber-400` warnings) alongside right-aligned `tabular-nums` line numbers.
- **Monaco Diff Viewer (`MonacoDiff.jsx`) & Reviewer Audit Gate (`ReviewAudit.jsx`):** `460px`-tall split/inline Python diff container with file chips and `+`/`-` counters; paired with a two-metric audit verdict card (`Root Cause Fixed`, `Regression Risk`, `APPROVED`/`REJECTED` pill, and `Audit Rationale` well).

## Do's and Don'ts

### Do:
- **Do** preserve both polarity CSS variables (`:root` `#f4f6fa`/`#ffffff` and `html.dark` `#090d16`/`#0f172a`) so every surface and border adapts cleanly when toggled from the header.
- **Do** separate adjacent metrics and pipeline stages with `1px` hairline borders and shared `divide-x`/`divide-y` grids instead of individual shadowed cards.
- **Do** reserve semantic colors strictly for execution states and agent roles (`#38bdf8` Architect, `#6366f1` Coder/Primary, `#10b981` Pytest Pass/Reviewer, `#f43f5e` Failure, `#f59e0b` Warning).
- **Do** enforce `tabular-nums` and `JetBrains Mono` on every run ID, well coordinate, duration, iteration counter, and terminal line index.
- **Do** keep `Terminal` log bodies locked to `#090d16` even in light mode so Pytest tracebacks retain dark-field readability.

### Don't:
- **Don't** place gradient fills on display headings, add decorative `backdrop-filter` glass blur, or insert eyebrow pills above hero titles.
- **Don't** apply drop shadows to in-flow cards, specimen wells, or navigation rails; shadows are restricted to floating `AuthModal` and `Toast` portals (plus the range thumb).
- **Don't** fabricate placeholder benchmarks, customer logos, or synthetic pass rates in empty states; render explicit honest empty telemetry (`—`) with direct launch links.
- **Don't** use external CDN font links or icon font stylesheets; keep `Archivo`, `Schibsted Grotesk`, and `JetBrains Mono` self-hosted in `/fonts/`.
- **Don't** split `4px` status pills into tall rounded-full marketing capsules; keep badges rectangular (`4px`–`6px` radius) with `6px` circular signal dots inside.
