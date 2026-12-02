# Program Manager UI layout v1

Branch `feat/program-manager-ui-layout-v1`, base `origin/main` @ `fda49ca` (popup v2 production head).
Scope: layout/presentation only. No change to data flow, auth/recovery, recommendation, plannedSets,
session builder, initial search, Print Agent, popup business logic or Program Studio.

## 1. Analysis (before)

| Area | Structure before | What limited viewport use |
| --- | --- | --- |
| Page shell | `AppLayout` (100dvh, overflow hidden) → `PageContainer` `maxWidth: 1520`, `py: md 4`; header toolbar `maxWidth: 1440` | 1920 screens used ~1440–1520px; 64px vertical padding |
| Workflow | `Stack spacing md 4` + `centeredWorkflowSx(1360)`; each step re-centred at its own width (1160 / 1320 / 1080 / 1180) | every step a narrow centred column; 32px gaps |
| Step indicator | 5 steps, 30px circles, 19px labels, `pb 2.25` + divider | ~56px of height |
| Member selection | 46px title → full-width input → 8-col initial grid (2 rows × 70px) → member grid **`maxHeight: 32vh`**, 2 columns × 86px → 92px continue button below | list capped at 32vh: **6** members visible at 1920×1080, **4** at 1366×768; continue button **off-screen at 1366×768**; portrait centred with large empty bands |
| Condition | 46px header; grid [body map card \| 4 groups (scroll)]; 5-chip summary card + 94px recommend button **below** | at 1366×768 only 11 of 18 choices visible without scrolling |
| Recommendation (single target) | 1080px column, one scroll area: program card + list (`maxHeight 320`) + analysis 2-card grid + alternatives; proceed button inside the scrolled card | proceed button **scrolled out of view** at 1920×1080 and 1366×768 |
| Trainer popup | `maxWidth="md"` (900px); title 34px, program name 28px below the message | at 1920 a 900px island; program name weaker than the generic title |

Fixed/max-width constraints found: header 1440, PageContainer 1520, workflow 1360, step widths 1160/1320/1080/1180,
member list 32vh, recommendation list 320px, popup 900px, body map 390/320px fixed height.

Functional logic change needed: **none**. All changes are JSX structure and `sx`.

## 2. Responsive grid

Shared tokens (`src/design-system/tokens/kiosk.ts`): `kioskLayout` (shell 1840, gutters, section/column gaps,
side panel `clamp(320px, 26%, 440px)`) and `kioskText` (page title / section title / primary value / body / meta / helper).

Steps 1–3 share one frame:

```
stepFrame (flex column, fills height)
├─ header / toolbar (flex: none)
└─ body grid (flex 1, minHeight 0)
   lg+ (landscape desktop): [ main content ............ ][ side panel ]
                             lists scroll inside          summary scrolls, actions pinned bottom
   < lg (portrait/narrow):   [ main content (shrinks + scrolls first) ]
                             [ panel bar: summary | actions           ]
```

- Member selection: toolbar = title · search · 15 initials in **one row at xl**, two rows below xl; results grid
  `auto-fill minmax(240px, 1fr)` (5 columns at 1920, 4 at 1366/1080), 72px cards; panel = selected member,
  selection state, lookup state (neutral wording, never reveals a trainer program), continue action.
- Condition: lg 3 columns `[target + body map][fatigue/condition/sleep/alcohol][summary panel]`; body map scales to the
  space left (no fixed height); below lg one scroll region + panel bar; portrait stacks to one column.
- Recommendation: program header + full exercise list (table rows, scrolls inside) | panel with analysis,
  alternatives and actions (`이 프로그램으로 진행하기`, `운동 구성 편집하기`).
- Popup: up to 1120px wide, small label title + 36px program name + `N개 운동 · N세트`, rows
  `[순서][운동명 / memo][세트]`, list-only scroll, actions fixed. Set text still comes from `formatRecommendationSets`.

## 3. Brand logo slot

- One asset folder: `src/assets/brand/` (`basecamp-logo.png`, optional `-dark` / `-light`), discovered with
  `import.meta.glob` so a missing file never breaks the build.
- One component: `BasecampLogo` (`header` · `compact` · `dialog` · `print`), height-driven, `object-fit: contain`,
  `width: auto`, no filter. Decorative uses get `alt=""` + `aria-hidden`.
- No official PNG yet → header keeps the `BASECAMP` text wordmark, other slots render nothing. No placeholder art.
- Replacement: drop `basecamp-logo.png` into `src/assets/brand/` and rebuild (verified with a throwaway PNG that was then deleted).

## 4. Verification

`scripts/e2e-kiosk-ui-layout.emulator.mjs` (`npm run test:kiosk-ui-layout:e2e`) seeds a fixed emulator fixture
(24 members / 22 with initial ㄱ, an 8-exercise trainer default with long memos, three 6–7 exercise CHEST programs)
and captures + asserts each screen at 1920×1080, 1366×768 and 1080×1920.
Screenshots: `outputs/ui-layout/{before,after}/<screen>-<W>x<H>.png` (git-ignored), metrics in `metrics.json`.

| Metric | 1920×1080 | 1366×768 | 1080×1920 |
| --- | --- | --- | --- |
| Members fully visible (22 results) | 6 → **22** | 4 → **22** | 12 → **22** |
| Continue action visible | yes → yes | **no → yes** | yes → yes |
| Condition choices visible (of 18) | 18 → 18 | 11 → **18** | 18 → 18 |
| Recommendation proceed visible | **no → yes** | **no → yes** | yes → yes |
| Popup width | 900 → 1120 | 900 → 1120 | 900 → 1016 |
| Horizontal overflow | 0 → 0 | 0 → 0 | 0 → 0 |

## 5. Not in v1 (v2 candidates)

- Step 4 (운동 구성): centred 1180 column, list `maxHeight 42vh`, add/print actions stacked below → same frame +
  side panel (exercise count, add, `출력 준비하기`) would remove the vertical stack.
- Step 5 (출력 확인) and multi-target recommendation: still on the v0 widths (`kiosk.contentMaxWidth` / 1080).
- Print preview already uses `lg: minmax(0, 1fr) 360px`; align it with `KioskSidePanel`/shell tokens and replace
  `maxHeight: calc(100dvh - 470px)`. A5 output can adopt `<BasecampLogo variant="print" />` once the PNG exists.
