# Program Manager UI layout v1

Branch `feat/program-manager-ui-layout-v1`, base `origin/main` @ `fda49ca` (popup v2 production head).
Scope: layout/presentation only. No change to data flow, auth/recovery, recommendation, plannedSets,
session builder, initial search, Print Agent, popup business logic or Program Studio.

## 0. Device priority (revision 2)

Primary device is the **1080×1920 portrait kiosk**. Design decisions are made there first; landscape is a
progressive enhancement, not the reference layout.

| Priority | Viewport | Role |
| --- | --- | --- |
| Primary | 1080×1920 | base styles (`xs`/`md`): one column, long-height content, action bar pinned to the bottom |
| Secondary | 1920×1080 | `lg`+ enhancement: right-hand summary/action column, 2–3 column bodies |
| Fallback | 1366×768 | same `lg` layout, tighter sizes; nothing primary leaves the viewport |

Portrait rules: no multi-column layout forced from landscape; the content row takes the long height and scrolls
when it must; the primary action lives in a bar pinned to the bottom of the viewport (same place on every step).

| Screen | Above the fold (portrait, asserted) | Scrollable | Touch path |
| --- | --- | --- | --- |
| 회원 선택 | search, 15 initials (72px), result cards in 3 columns (92px), selected member + continue (pinned bar) | long result lists inside the result area | initial → member card → continue at the bottom bar |
| 컨디션 확인 | body part (84px buttons), fatigue / condition / sleep / alcohol (148px cards), summary chips + recommend (pinned bar) | nothing at this content size | top-to-bottom answering order, finishing at the bar |
| Trainer popup | label, program name, all 8 exercises with memo, both actions (92px) | list only, when it does not fit (landscape fallback) | read down the list → actions directly below it |
| 오늘의 추천 프로그램 | program name, meta, full exercise list (80px rows), selected program + proceed (pinned bar) | analysis, cautions, alternatives (below the list) | read list → proceed in the bar; alternatives on scroll |

Portrait metrics (fixture): 22/22 members, 18/18 condition choices, 6/6 exercises and 8/8 popup rows above the
fold; action bars at y 1739–1910 of 1920.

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
   base (portrait, primary): [ main content (long height, scrolls)   ]
                             [ pinned action bar: summary | action   ]
   lg+ (landscape enhance):  [ main content ............ ][ side panel ]
                             lists scroll inside          summary scrolls, actions at its bottom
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

## 6. Portrait polish (revision 3)

Structure unchanged; portrait (`md`) sizing only, landscape metrics identical. The theme spacing unit is 4px, so the
v1 portrait gaps were half of what the tokens intended; `kioskLayout` now carries portrait values with `lg` restoring
the landscape ones. Measured with the same fixture (`outputs/ui-layout/polish-before` → `polish-after`, 1080×1920):

| Item | Before | After |
| --- | --- | --- |
| Header / step indicator height | 53 / 32px | 65 / 44px |
| Member card / grid gap | 92px / 5px | 104px / 10px |
| Search field / initial button / gap between | 44 / 72 / 23px (misaligned) | 72 / 72 / 12px |
| Dead space list → action bar (member) | 740px | 568px |
| Body map area | 360px | 312px |
| Condition card | 148px | 164px |
| Dead space choices → action bar (condition) | 235px | 133px |
| Exercise row (recommendation) | 80px | 92px |
| Analysis block padding | 6px | 14px |
| Dead space content → action bar (recommendation) | 587px | 383px |
| Selected label contrast (WCAG) | 8.56 (gold on gold fill) | 15.37 (ivory on olive fill); description 9.38 |
| `운동 구성 편집하기` | text button, 56px | outlined, 64px |

Remaining space on the member screen is fixture-sized (22 members); a real member list fills it. No content,
decoration or filler was added. Popup: spacing/typography only (headline 38px, row padding), logic/scroll/actions unchanged.

## 7. Landscape recommendation balance (revision 4)

Landscape (`lg`+) only; portrait 1080×1920 screenshots are pixel-identical before/after.
Stretch source: the step-3 grid used `gridTemplateRows: lg "minmax(0, 1fr) auto"`, so the analysis aside filled the
`1fr` row (default `align-self: stretch`) and the CTA box was pushed to the grid's bottom edge.
Change: `lg` rows `minmax(0, auto) auto minmax(0, 1fr)` with areas `"main insights" "main actions" "main ."` — the
analysis is content-sized (still shrinks and scrolls on short viewports), the CTA follows directly, the leftover height
goes to an empty trailing row. The program card spans all rows, so its scroll cap is unchanged. CTA is not sticky on landscape.

| Metric (same fixture) | 1920×1080 before → after | 1366×768 before → after |
| --- | --- | --- |
| Right column height (analysis + CTA) | 903 → 602px | 591 → 583px |
| Right column bottom vs program card bottom | +452 → +151px | +140 → +132px |
| Analysis → CTA gap | 8 → 8px | 8 → 8px |
| Proceed visible / horizontal overflow | yes / 0 | yes / 0 |

At 1366×768 the analysis content is taller than the space available, so it keeps scrolling inside its box as before.
