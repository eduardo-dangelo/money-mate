# Feature inventory

Status: `locked` = must not regress · `evolving` = still iterating

<!-- Newest first -->

### Four-tab navigation
- Status: evolving
- What: Snapshot, Trends, Plan, and Accounts & sources without a global FAB; that tab owns Add files.
- Paths: `src/app/(tabs)/_layout.tsx`, `src/app/(tabs)/files.tsx`, `src/components/AddSheet.tsx`, `src/components/UploadEmpty.tsx`
- Invariants: Tabs are Snapshot `/`, Trends `/trends`, Plan `/plan`, Accounts `/files` (tab bar label short; screen title “Accounts & sources”). No FAB or rail Add. Upload / photo / samples only from that tab’s “Add files” and the empty inline upload area. Connect a bank stays Coming soon. Shortfalls use amber, never red (coral `#F07A7A` only for spending figures).
- Updated: 2026-12-16

### Snapshot
- Status: evolving
- What: Greeting → stock-style balance sparkline + accounts sources → Health & FU → Averages → Totals (with Where your money goes nested).
- Paths: `src/app/(tabs)/index.tsx`, `src/app/health-analysis.tsx`, `src/app/fu-breakdown.tsx`, `src/app/averages-breakdown.tsx`, `src/app/balance-breakdown.tsx`, `src/app/totals-breakdown.tsx`, `src/app/where-breakdown.tsx, `src/components/StaggerEnter.tsx`, `src/components/SlotMachineNumber.tsx`, `src/domain/engine/health.ts`, `src/domain/engine/fuMoney.ts`, `src/domain/engine/averages.ts`, `src/domain/engine/balanceSeries.ts`, `src/domain/engine/totalsPeriod.ts`
- Invariants: No hero safe-to-spend, This month, Coming up, or How can I save. Home timeline is total balance (soft cubic history + short dashed look-ahead, thinned month guides/labels, direct-drag scrub, no horizontal chart scroll). Series never flat-fills before first real month. Range chips: All time / year when they have real months; 1Y/5Y only if history reaches that far. Idle marker is today’s combined total. Scrub drag hides the pin label and shows a floating card popover (card bg, hairline, 12 radius, soft shadow, caret; spring scale 0.4→1.05→1 enter / quick scale-out exit) tracking finger Y with no top clamp (projection can rise above the chart pad); popover £ rolls once on open immediately (playId 1, 1600ms settle), then switches to a static live £ readout for the rest of that drag so snaps cannot re-trigger the slot; muted `/m` + month meta; release restores the pin number. Balance history line draws once when the chart is ~80% in view (history pen-trace 1139ms ease-out `0.04,0,0.02,1`; projection mask starts 104ms before history ends; number fade + settle start 191ms before end / t≈0.948s (475ms projection; number fade 228ms + settle 362ms / 2 steps / 10ms stagger; area fill clipped to line progress)); no scroll re-trigger). Projection line uses `strokeOpacity` 0.45. “See full breakdown →” under the chart opens `/balance-breakdown` (passes chart `range`; hero total; bank/invest/look-ahead delta; accounts; Trends-style horizontal pivot Data table of logged history months via `buildBalancePivotTable` — Overview + per-account blocks, collapsible; month-by-month list in chart order with Projected badge). Balance card shows Accounts & sources logo row (banks/files/manual; `AccountSourcesChips` FadeInRight cascade 360ms / 48ms step / 10px) with See all sheet. Health uses a donut with centered score; animation plays once when the health card is ~80% in view (no scroll re-trigger). Subtle Recalculate control replays the health pie animation once (does not double-fire when the spinner clears; FU roll stays one-shot). Main score and status `N · 100` count 0→score in lockstep (thin seed→score, ~3.85s ease-in-out with a dominant decelerating settle). Account Health title/icon stay visible; band/`N · 100`, sentence, and Recalculate show shimmer skeletons during the score animation, then crossfade in together when it finishes (ring + counting number stay visible during). Recalculate keeps chrome visible with a spinner while replaying. FU runway figure uses a one-shot slot-machine digit roll on the same ~80% visibility trigger (`SlotMachineNumber`, 1 decimal); the balances÷spend footnote plus both “See your full analysis →” (`/health-analysis`) and “See full breakdown →” (`/fu-breakdown`) stay skeletonized until the roll settles, then crossfade in together. FU tip explains the idea and formula only (no personal figures). Breakdown screen lists balances by account, averages, stress-adjusted spend, and month-by-month spend/income/leftover. FU tip explains normal spend while income continues, then ~10% less once the cushion drains. FU = total balances ÷ stress-adjusted monthly spending (10% below average after income stops). Transfers and repayments excluded from income/spend. Averages card shows in / out / leftover with `SlotMachineNumber` settle (650ms / 2 steps / 25ms stagger / ease `0.02,0,0.01,1`) once when ~80% in view (no scroll re-trigger); Day/Week/Month/Year chips re-bump after first reveal; static muted-gray period suffix `/d` `/w` `/m` `/y` (baseline-aligned) beside values; no on-card category list. “See full breakdown →” opens `/averages-breakdown` (passes granularity; hero settle + same period suffix; window totals; spending-by-category with violet bars scaled to the largest category). Totals card shows Total in / Total out / Leftover with the same `SlotMachineNumber` settle as Averages (650ms / 2 steps / 25ms stagger / ease `0.02,0,0.01,1`) once when ~80% in view (no scroll re-trigger); single-row period chips current year first, then All time, then older years; defaults to current year; always all accounts (no account/month filter); period changes re-bump after first reveal. “See full breakdown →” opens `/totals-breakdown` (passes period; hero SlotMachine settle for in/out/leftover; by-account; category bars; Trends-style monthly data table; month-by-month). Where your money goes nests in the Totals card below a fuBlock hairline divider (no own period chips); follows Totals period; top 5 merchants by amount with share bars; “See full list →” opens `/where-breakdown` (full merchants + by-type buckets). Snapshot cards cascade via `StaggerEnter` (child-index delay, FadeInDown 400ms / 80ms step / 12px rise) — not manual per-card delays.
- Updated: 2026-12-17

### Trends charts and data table
- Status: evolving
- What: Balance timeline, totals bars, Charts | Data table switch, pivot CSV export.
- Paths: `src/app/(tabs)/trends.tsx`, `src/domain/engine/balanceSeries.ts`, `src/domain/engine/totalsChart.ts`, `src/domain/engine/dataTable.ts`
- Invariants: Overview Total violet / Bank lavender / Net mint on one £ axis. No monthly averages, FU, or where-money-goes on Trends. `Settings.trendsView` persists the switch.
- Updated: 2026-12-14

### Plan calculator
- Status: evolving
- What: Savings calculator with auto-suggested target plus projection and tweaks.
- Paths: `src/app/(tabs)/plan.tsx`, `src/domain/engine/budget.ts`, `src/components/ProjectionCard.tsx`, `src/components/TweakList.tsx`
- Invariants: No Goals UI or sim cards. Limit = avg income − monthly save. Suggested save = surplus × 1.1 → nearest £10 until user sets target. Sam seed £170 / limit £2,338.
- Updated: 2026-12-14

### Files library and viewer
- Status: evolving
- What: Month-grouped files with filters, retained originals, Original / What we found viewer, Delete and Re-scan, top Add files.
- Paths: `src/app/(tabs)/files.tsx`, `src/app/file/[id].tsx`, `src/data/documentStore.ts`, `src/ingest/ingest.ts`
- Invariants: Originals are stored under document storage via `localUri`. Connection model exists; connect UI gated by `BANK_CONNECTIONS_ENABLED`. Delete recalculates the ledger.
- Updated: 2026-12-14

### Sample ledgers
- Status: evolving
- What: Three Sam Jul–Dec 2026 datasets with balances, eToro, card links, and transfers.
- Paths: `src/data/sample.ts`, `src/data/pdfSample.ts`
- Invariants: Presets `one_bank`, `several_banks`, `full`. ≥2 surplus and ≥2 short months. Dec Bank £3,080 + eToro £4,085 = Total £7,165. FU 3.4 months (stress-adjusted spend 10% below average after income stops); health 50 Tight; averages £2,508 / £2,352; all-time £15,048 / £14,112 / +£936.
- Updated: 2026-12-14

### iOS scene lifecycle
- Status: evolving
- What: The window is created from a UIScene so iOS 27 allows the app to launch.
- Paths: `plugins/withIosScene.js`, `ios/MoneyMate/AppDelegate.swift`, `ios/MoneyMate/Info.plist`
- Invariants: `UIApplicationSceneManifest` names `SceneDelegate`. React Native starts from `scene(_:willConnectTo:options:)`. Cold-start URLs go through the app delegate.
- Updated: 2026-12-13

### iOS native modules
- Status: evolving
- What: Expo modules build from source so `ExpoModulesProvider` registers and `ExpoCrypto` loads on device.
- Paths: `plugins/withSourceExpoModules.js`, `app.json`, `ios/Podfile.properties.json`
- Invariants: `EXPO_USE_PRECOMPILED_MODULES` stays `false`. App launch does not force-load `ExpoModulesProvider`. The ledger can load `expo-crypto` on device.
- Updated: 2026-12-13

### iOS deployment target
- Status: evolving
- What: Pod install raises any iOS pod target below 15.1 so Xcode accepts RNSVG's filters bundle.
- Paths: `plugins/withIosDeploymentTarget.js`, `app.json`, `ios/Podfile`
- Invariants: `RNSVG-RNSVGFilters` is not left at 12.4. The app target stays 16.4. The plugin re-applies the bump on prebuild.
- Updated: 2026-12-13

### Financial engine
- Status: evolving
- What: Pure pence maths for health, FU, averages, totals, balance series, charts, table, budget, tweaks, projection.
- Paths: `src/domain/engine/`
- Invariants: No LLM calls. Sam FU 3.4 / health 50 / Plan £170·£2,338 locked in tests. FU runway divides balances by stress-adjusted spend (10% below average) once income has stopped. Transfers and repayments excluded from income/spend averages and totals.
- Updated: 2026-12-14

### Ingestion
- Status: evolving
- What: UK CSV adapters, PDF text extraction, merchant categories, and PII redaction before any optional AI call.
- Paths: `src/ingest/csv.ts`, `src/ingest/pdfText.ts`, `src/ingest/pii.ts`, `src/ingest/ai.ts`, `src/domain/merchants.ts`
- Invariants: Known bank headers parse without a model. Identifiers are stripped before an external call. Unreadable files fall back to a manual entry. Imports keep the last 12 months. Uploaded bytes are retained for viewing.
- Updated: 2026-12-14
