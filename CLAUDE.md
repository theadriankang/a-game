# A-Game — project context for Claude

Read this file first in any session working on this repo. It's the shared
source of truth for contributors (Adrian, Keith, anyone else who joins) and
for each of our own Claude sessions, so we don't re-explain context or
re-litigate decisions every time — and so nobody ships something that
quietly contradicts what someone else already decided or already built.

**Keep this file current.** When you ship a feature, fix something notable,
or make a design decision worth remembering, add a line to the right
section below in the same commit (or a follow-up one). When a "Future
plans" item gets built, move it out of there and into "What's shipped."

## What this is

A-Game is an open-source, NUSMods-style module planner for NUS students:
drag-and-drop semester planning, prerequisite/corequisite/preclusion
checking against the public NUSMods API, degree-requirement tracking,
an S/U budget tracker, and AI-assisted "community signal" summaries per
module. Anyone can create their own account — no shared login, no single
PIN; your plan and your exemptions are yours alone.

Stack: Next.js (App Router) + TypeScript, Prisma + Postgres, NextAuth,
Tailwind, the NUSMods API for module data, and the Anthropic API (plus an
opt-in SoCLaaS alternate) for the community-signal reports.

Repo: `theadriankang/a-game` (public, MIT).

## How we work on this repo

- Build feature by feature, with separate, clean commits per feature —
  the commit history is meant to read well on its own.
- Keith doesn't have DB access, so he works on feature branches and pushes
  those rather than `main`.
- Commits are pushed by whoever wrote them, from their own machine — not
  from inside a Claude session.
- Claude is not shown as a contributor/co-author on commits in this repo.

## What's shipped

**Auth & onboarding** — email/password auth (NextAuth + Prisma), forgot-password
via Resend, a cascading Faculty/Programme + Polytechnic/Diploma onboarding flow
that auto-fills exemptions and S/U budget from NUS's published rules, and
(as of Nov 29) a five-step onboarding flow with transitions.

**Planner core** — real semester-grid planner with drag-and-drop between
columns, prereq/corequisite/preclusion checking against NUSMods data (with a
popover that names the missing prerequisite and accounts for the student's
own exemptions and plan), per-module S/U, duplicate-module blocking, a
"Reserved bin," a "Still to clear" rail for specific compulsory gaps, and
semester locking (done semesters are uneditable in the planner + Settings).
Status (Done / In progress / Planned) used to be derived purely from
semester + date; as of Nov 29 it's a per-module override
(`PlannerEntry.phaseOverride`) settable from a button on the card, which
flows through degree progress, Pathways, and the What-if simulator.

**Degree requirements & Pathways** — requirement bucketing resolved per the
user's actual programme (not hardcoded to one degree), a minor/second-major
fit recommender, residential college (RC) requirements, and programme
nudges with specialisations. "Minors" was renamed to **Pathways** (Nov 29):
filters, faculty grouping, uniform cards, a DB-backed programme pipeline.

**What-if sandbox** — named scenario snapshots, an auto-recommender that
plans remaining semesters (correct OR/AND prereq handling, tops up
under-loaded semesters, accounts for exemptions), semester locking moved
here from the main planner.

**Module info & research** — a full module info page, an "At a glance"
panel (workload/dept/prereqs), a prereq/unlocks flow diagram, AI-synthesized
"community signal" module analysis with Claude as the default LLM and
SoCLaaS as an opt-in alternate (user-configurable in Settings).

**Notifications & usage** — Telegram account linking so analysis-ready
notifications reach someone, a Settings step for the webhook setup, and a
usage/cost page with rolling digit counters and a weighted keyword cloud.

**Admin** — an admin analytics dashboard.

**UI/layout** — a recent pass (Nov 29, Keith) made several things sticky
while scrolling: the Reserved bin, the MC breakdown strip (moved to a slim
strip at the bottom), and the planner banners; pathway modules can now be
added directly from Pathways cards/detail pages; programme nudges
collapsed into slim chips.

**Theming (Nov 29)** — Light/Dark via `next-themes` (`data-theme` attribute,
system-aware, toggle in the bottom-right corner on every page), plus a real
"glass" material in the Apple-Liquid-Glass sense: `--glass-blur` /
`--glass-tint-alpha` / `--glass-tint-color` CSS custom properties
(`app/globals.css`, `.glass-surface` utility — `backdrop-filter: blur()`
blended with a tinted `color-mix` background), all driven from a single
Settings → Appearance card (`app/settings/settings-panel.tsx`,
`src/lib/appearance.ts`, persisted to `localStorage`, applied app-wide via
`src/components/glass-bootstrap.tsx`):
- Theme: Light/Dark segmented control (System is still available from the
  corner toggle, just not duplicated in Settings).
- Glass surfaces: an on/off control, and — only when on — a 0–100% "how
  glassy" slider (step 10) controlling blur + translucency together, plus
  a background-tint swatch row (blue/purple/green/orange) for the blurred
  backdrop specifically.
- Currently applied to one floating surface as the reference
  implementation: the prerequisite-violation popover
  (`app/planner/violation-badge.tsx`). Other floating panels (Pathways
  filter dropdown, module-code input, S/U budget dialog, etc.) don't use
  `.glass-surface` yet — extending it there is just adding the class name,
  same pattern.
- This was prototyped first as a standalone interactive mockup in a
  Claude artifact (not in this repo) before being built for real, including
  an earlier iteration with a per-UI accent-color picker that got cut
  before this version — see "Future plans" below for that idea.

## Needs fixing

- **Stale Prisma client / `.next` type cache.** As of the `phaseOverride`
  migration (Nov 29), `tsc --noEmit` throws on `app/planner/page.tsx`
  (`Entry` missing `phaseOverride`) and on `src/lib/programmes/store.ts` /
  `scripts/programmes/load.ts` (`prisma.programme` not found on the
  client type). This is a stale generated Prisma client, not a real type
  error — `npx prisma generate` needs to be run and committed/regenerated
  properly (it failed in a sandboxed session here because that environment
  couldn't reach `binaries.prisma.sh`; should work fine locally). There's
  also a stale `.next/types/validator.ts` reference to the old
  `app/minors/page.js` route from before the Pathways rename — a clean
  `.next` rebuild should clear it.
- **README is out of date.** It still says "Early scaffold... planner UI
  ... being built next" — that's all shipped now. Worth a rewrite pass.

## Future plans

- **Per-UI accent color picker (à la macOS/Radix Themes) — shelved for
  now, not scrapped.** The idea: a second, independent axis from
  light/dark that recolors just `--accent` (and derived tint/border
  tokens) without touching backgrounds/text — same pattern as the glass
  tint above, but applied to the whole UI's accent instead of just the
  glass backdrop. Blue (current) was the safe default; purple tested
  well in dark+glass; green conflicts with the existing semantic
  "Done" status green and orange leans into the existing amber
  "needs attention" hue — worth remembering before re-raising this,
  so we don't redo the same evaluation from scratch.
- **Extend `.glass-surface` beyond the one reference popover** — Pathways
  filter dropdown, module-code input, S/U budget dialog, exemption
  suggestions, programme-detail overlay all currently use a flat
  `bg-surface` and would pick up glass for free by switching classes.

Add new future-plan items above this line as they come up, and move
finished ones up to "What's shipped."
