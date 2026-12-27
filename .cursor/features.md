# Feature inventory

Status: `locked` = must not regress · `evolving` = still iterating

<!-- Newest first -->

### Home balance chart scrub & day detail
- Status: evolving
- What: Fixed-width daily balance chart on Snapshot with an M/Q/Y toggle in the title row whose purple selection highlight slides to the tapped button, a period chip (tap for an anchored picker, drag to step with a slot-reel label), a touch-to-scrub popover (day net + balance sum), a hold-to-open day-detail modal, a Totals section under the chart whose in/out/leftover figures follow the same selected month, quarter, or year, and a Where your money goes category breakdown for that same period.
- Paths: `src/app/(tabs)/index.tsx` (`HomeBalanceTimeline`, `PeriodReelLabel`)
- Invariants: Defaults to Yearly on the latest period with data. The M/Q/Y highlight slides to the selected button over 200ms with a quintic ease-out; tap targets and labels stay fixed. Totals under the chart use the same sparkRange and displayed period as the chart, sit after a divider, and re-roll the slot figures when that period changes. During a period drag, Totals and Where your money goes stay on the current period until the swipe commits past 40px; a cancelled drag leaves those figures on the current period, hides the incoming chart, then zeros the slide direction, unmounts it, and drops the clip; a newer drag invalidates that leftover cancel cleanup so it cannot run during the next swipe. See full breakdown under those figures opens `/totals-breakdown` for the chart period's year. Where your money goes under those totals lists spending categories for the same chart period. See full list under those categories opens `/averages-breakdown`. Chart-period Totals, chart-period Where your money goes, and Accounts & sources each have an info button that opens a tip sheet. The Account balance title has no info button. The Account balance view has no See full breakdown link, and `/balance-breakdown` is gone. Month, quarter, and year windows plot the same daily balance points inside that calendar span; quarter labels read Q1 2026 through Q4 2026. The picker and chip drag only offer periods with transactions; one drag = one step, with no reel at the data edges. Scrub snaps to the nearest point with a 180ms glide; the tooltip never sits below the line; releasing clears it. Popover amounts always show 2 decimals. The day-detail hold timer (500ms) restarts on every snap, so scrubbing to a day and pausing opens it; lifting cancels. Firm press also opens it, but only on iOS devices reporting force > 0. The open path never exits silently and shows an empty state for days with no transactions. In the day-detail modal, slot-machine digit animation is reserved for Net and Balance only; the date title and transaction amounts stay plain text, and transaction rows cascade-fade in on open and on each day swipe. In Monthly, Quarterly, and Yearly views, a dot strip below the chart (outside the scrub area, max 5 faded dots, oldest left) steps one period per horizontal swipe using the same logic as the chip drag. Chip/dot swipes keep the chart under the finger for the whole drag, with the adjacent period moving in beside it; releasing past 40px finishes that same slide over 320ms with no snap back to center, and the incoming line and fill redraw with the first-load pen-trace as that slide starts. Incoming axis labels, vertical grid lines, start balance, and start dot render with the incoming chart from the first frame of that draw, and the preview keeps the incoming period's points until the land swap. The landed chart continues that same single draw instead of starting a second pen-trace. The end balance label, end dot, and slot-machine roll stay hidden until that one pen-trace finishes, then appear at that same moment with no extra delay. The end value label is right-aligned to the end of the chart line, and the line runs to the chart's left and right edges with only enough pad for the start and end dots. Period dots update when the swipe lands. Daily series walk each account once, home strips are cached by range and anchor, and neighbor strips fill after the land paint so M/Q/Y switches and period swipes stay responsive. Releasing earlier settles the chart back. If any bank account in the window has no balance anchor (`unanchoredAccountIds` from `buildBalanceSeries`), the chart still draws the shape but withholds every absolute balance figure (start label, end pin, tooltip balance, modal Balance row) and shows a link that opens `StartingBalancePrompt` for that account. Non-swipe period changes still redraw from scratch. Day-detail swipes wrap across period edges: stepping past the first/last transaction day switches the chart to the adjacent period with data and lands on its last (older) or first (newer) transaction day, with the modal staying open. On the chart, touches starting more than 16px above the line swipe periods (same 40px commit); touches on or below the line scrub and open the tooltip. The history line and its area fill are mint when the period's last actual balance is at or above its first, coral when below.
- Updated: 2026-12-27

### Open Banking statement converter
- Status: evolving
- What: CSV and extracted statement text convert to Open Banking v4.0.1 `OBReadTransaction6` JSON, then an adapter turns that payload back into the same ingest draft `linkSource` already consumes. Bundled bank mocks load through that same adapter as selectable samples.
- Paths: `src/ingest/openBanking.ts`, `src/ingest/ingest.ts`, `src/data/openBankingSamples.ts`, `mock-data/natwest-open-banking.json`, `mock-data/natwest-reward-card-open-banking.json`, `mock-data/amex-open-banking.json`
- Invariants: Every converted transaction has AccountId, CreditDebitIndicator, Status `BOOK`, BookingDateTime, and an unsigned Amount with Currency. Running balances become the transaction Balance block and statement balance anchors. Upload still converts inside ingest. Tapping John Doe sample data loads every mock JSON in the group in one pass; each bank stays its own connection and account. Tapping a bank sub-card loads only that bank. NatWest current mock keeps the original 210 rows through 11 Sep 2026 and appends only later rows from the newer statement. NatWest Reward card mock includes the 16 Sep 2026 statement, so the August–September 2026 gap is closed. Card payments flagged `InternalTransfer` stay in the list and still move the card balance, and they are excluded from spending and net. Matching NatWest current-account `NATWEST` direct debits use the same flag. Amex Gold mock covers 26 Oct 2025–24 Dec 2026 statements; `PAYMENT RECEIVED` credits and the returned-payment reversal are `InternalTransfer`, and matching NatWest `AMERICAN EXP 8841` payments use the same flag. Dev JSON viewer is `__DEV__` only at `/debug/open-banking-sample`.
- Updated: 2026-12-26

### Source-agnostic accounts & balance anchors
- Status: evolving
- What: Every input source links its transactions to a matched-or-created account and writes balance anchors; balances roll forward from anchors through that account's transactions.
- Paths: `src/domain/engine/accounts.ts`, `src/ingest/ingest.ts`, `src/data/LedgerContext.tsx`, `src/domain/engine/balanceSeries.ts`
- Invariants: All drafts go through `linkSource` (match by provider + type, then last-4 mask, then name). No opening balance → derived opening = closing walked back through the source's transactions (`source: 'derived'`). No anchors at all → relative running total and `needsStartingBalance` set until `setStartingBalance` pins one (`source: 'user'`). Anchors and source-created accounts are dropped when their source is removed (`syncSourceAccounts` in `prepareLedger`). Sample accounts (no `sourceIds`) keep their stored balances; the several_banks Dec balance test stays green.
- Updated: 2026-12-21

### Scheduled card
- Status: evolving
- What: Snapshot card with one chronological timeline of mock direct debits and standing orders, soonest first.
- Paths: `src/components/StandingOrdersCard.tsx`, `src/app/(tabs)/index.tsx`
- Invariants: Mock due dates are day offsets from today. Rows sorted by due date ascending; top 3 shown by default with a left-aligned "See all" / "Show less" toggle. Single section `Reveal`; its reveal re-staggers visible rows, and newly expanded rows stagger in on tap.
- Updated: 2026-12-20

### Projections card
- Status: evolving
- What: “Projections” card with written 3- and 6-month “At this rate…” readouts from the average monthly leftover, plus a plain two-point trend line.
- Paths: `src/components/ProjectionCard.tsx`, `src/components/SavingsPlanSection.tsx`
- Invariants: Header = lavender `trending-up-outline` + muted info icon. No chart/axes/labels. Positive leftover → mint “+£ saved”; negative → amber “−£ spent more than you earn” (never red). Trend line rises for saving, falls for overspending.
- Updated: 2026-12-19

### Card entrance transitions
- Status: evolving
- What: Cards fade in with a 12px rise (400ms) when ≥1% scrolls into view; simultaneous reveals cascade 80ms apart.
- Paths: `src/components/StaggerEnter.tsx`, `src/app/(tabs)/index.tsx`, `src/components/SavingsPlanSection.tsx`, `src/components/TripPlannerCard.tsx`
- Invariants: Each section between dividers has its own trigger (see `.cursor/rules/section-scoped-animations.mdc`); entrances and rolls replay on every scroll entry and reset when fully offscreen. Screens with revealing cards use `RevealScrollView` (re-checks each `Reveal` via `measureInWindow` on scroll). Savings calculator slot-machine entrance fires from its `Reveal` `onReveal` (same 1% trigger). Breakdown heroes + totals table cards, accounts, file detail all use `Reveal`. Trip summary (tap-driven) uses mount-time `cardEntering`, exits with 200ms fade + 0.96 scale.
- Updated: 2026-12-19

### Single-scroll home
- Status: evolving
- What: No tab bar or rail — Snapshot is one continuous scroll (no Trends or inline Accounts).
- Paths: `src/app/(tabs)/_layout.tsx`, `src/app/(tabs)/index.tsx`, `src/components/SavingsPlanSection.tsx`, `src/components/TripPlannerCard.tsx`, `src/app/accounts.tsx`
- Invariants: No PhoneBar / Rail. Order: greeting → balance → chart-period totals → chart-period Where your money goes → sources → Health & FU → Averages → Totals (with Where your money goes) → Savings calculator → Trip planner (looks-only) → next-N-months projection. No Trends, TweakList, or inline Accounts on the scroll. “See all →” on sources opens `/accounts`. `/trends` and `/plan` redirect to `/`; `/files` redirects to `/accounts`. Upload / photo / samples from Accounts screen Add files and empty upload. Connect a bank stays Coming soon. Shortfalls use amber, never red (coral `#F07A7A` only for spending figures).
- Updated: 2026-12-17

### Trip planner (UI shell)
- Status: evolving
- What: Simulated AI trip planner — tap-to-speak box fakes a Portugal plan summary, “Full breakdown” opens `/trip-breakdown`.
- Paths: `src/components/TripPlannerCard.tsx`, `src/app/trip-breakdown.tsx`, `src/data/sampleTripPlan.ts`
- Invariants: Header has lavender `airplane-outline` + muted info icon; explainer subtext under header. No real AI / speech yet — all data from `SAMPLE_TRIP_PLAN`. Summary card and breakdown page share the same sample data.
- Updated: 2026-12-19

### Snapshot
- Status: evolving
- What: Greeting → stock-style balance sparkline + chart-period totals + chart-period Where your money goes + accounts sources → Health & FU → Averages → Totals (with Where your money goes nested) → Plan (calculator + trip planner + projection).
- Paths: `src/app/(tabs)/index.tsx`, `src/app/health-analysis.tsx`, `src/app/fu-breakdown.tsx`, `src/app/averages-breakdown.tsx`, `src/app/totals-breakdown.tsx`, `src/app/where-breakdown.tsx`, `src/components/StaggerEnter.tsx`, `src/components/SlotMachineNumber.tsx`, `src/domain/engine/health.ts`, `src/domain/engine/fuMoney.ts`, `src/domain/engine/averages.ts`, `src/domain/engine/balanceSeries.ts`, `src/domain/engine/totalsPeriod.ts`
- Invariants: No hero safe-to-spend, This month, Coming up, or How can I save. Home timeline is total balance (soft cubic history + short dashed look-ahead, thinned month guides/labels, direct-drag scrub, no horizontal chart scroll). Series never flat-fills before first real month. Range chips: All time / year when they have real months; 1Y/5Y only if history reaches that far. Idle marker is today’s combined total. Scrub drag hides the pin label and shows a floating card popover (card bg, hairline, 12 radius, soft shadow, caret; spring scale 0.4→1.05→1 enter / quick scale-out exit) tracking finger Y with no top clamp (projection can rise above the chart pad); popover £ rolls once on open immediately (playId 1, 1600ms settle), then switches to a static live £ readout for the rest of that drag so snaps cannot re-trigger the slot; muted `/m` + month meta; release restores the pin number. Balance history line draws once when the chart is ~80% in view (history pen-trace 1139ms ease-out `0.04,0,0.02,1`; projection mask starts 104ms before history ends; end label and end dot appear when the history pen-trace completes (475ms projection; number settle 362ms / 2 steps / 10ms stagger starts with that appearance; area fill clipped to line progress)); no scroll re-trigger). Projection line uses `strokeOpacity` 0.45. Totals under the chart follow the chart's selected month, quarter, or year. Where your money goes between those totals and Accounts & sources lists spending categories for that same period. Balance card shows Accounts & sources logo row with See all opening `/accounts`. Health donut + FU + Averages + Totals behaviors unchanged from prior Snapshot invariants. Totals nests Where your money goes (fuBlock divider above section; no line under heading; top 3 merchants with IconBubble + stagger FadeInDown; See full list → `/where-breakdown`). Snapshot cards cascade via `StaggerEnter`.
- Updated: 2026-12-17

### Accounts & sources screen
- Status: evolving
- What: Full accounts/files/bank-connections config on `/accounts`; Snapshot only shows a sources preview + See all.
- Paths: `src/app/accounts.tsx`, `src/components/AccountsSection.tsx`, `src/app/(tabs)/index.tsx`
- Invariants: Not inline on Snapshot. See all / chips open `/accounts`. Add files and Coming soon bank connect live here. Empty state still offers Add files. A loaded Open Banking sample shows as a connected bank. Refresh sources sits below the cards and reloads every connected sample plus uploaded files in one pass. In dev, View Open Banking JSON opens the raw mock.
- Updated: 2026-12-26

### Plan calculator
- Status: evolving
- What: Savings calculator with auto-suggested target plus next-N-months projection — sits below Totals on Snapshot via `SavingsPlanSection`.
- Paths: `src/components/SavingsPlanSection.tsx`, `src/domain/engine/budget.ts`, `src/components/ProjectionCard.tsx`
- Invariants: No Goals UI, sim cards, or TweakList on the scroll. Limit = avg income − monthly save. Suggested save = surplus × 1.1 → nearest £10 until user sets target. Sam seed £170 / limit £2,338. All figures, £ gaps and % chips are `RollingAmount` slot numbers: full entrance roll (Averages timing) once the calculator card is ≥80% visible, then changed-digit-only rolls with £10 / 10-point snap thresholds. Figures show `£avg · ↑/↓%` vs monthly leftover (put aside), monthly spend (limit), and weekly spend (week / 4.33). Slider uses a Gesture.Pan session: track window frame frozen on grant, value from absoluteX only (clamped), children pointerEvents none, max one pointer; figures update to nearest £1 while dragging; £10 snap + ledger write only on release; suggest note stays mounted until commit so layout cannot shift mid-drag.
- Updated: 2026-12-18

### Files library and viewer
- Status: evolving
- What: Month-grouped files with filters, retained originals, Original / What we found viewer, Delete and Re-scan, top Add files — on `/accounts` via `AccountsSection`.
- Paths: `src/app/accounts.tsx`, `src/components/AccountsSection.tsx`, `src/app/file/[id].tsx`, `src/data/documentStore.ts`, `src/ingest/ingest.ts`
- Invariants: Originals are stored under document storage via `localUri`. Connection model exists; connect UI gated by `BANK_CONNECTIONS_ENABLED`. Delete recalculates the ledger. After delete, return to `/`.
- Updated: 2026-12-17

### Sample ledgers
- Status: evolving
- What: UK sample data chooser: John Doe sample data group of Open Banking bank mocks, plus three Sam Jul–Dec 2026 datasets.
- Paths: `src/data/sample.ts`, `src/data/pdfSample.ts`, `src/data/openBankingSamples.ts`, `src/components/AddSheet.tsx`
- Invariants: Chooser title is “UK sample data”. John Doe sample data is a group listing Monzo, Revolut, NatWest Reward, NatWest Reward card, and Amex. Tapping the group card loads every bank that has mock JSON; tapping a sub-card loads only that bank. Amex loads the Preferred Rewards Gold mock. Presets `one_bank`, `several_banks`, `full`. ≥2 surplus and ≥2 short months. Dec Bank £3,080 + eToro £4,085 = Total £7,165. FU 3.4 months (stress-adjusted spend 10% below average after income stops); health 50 Tight; averages £2,508 / £2,352; all-time £15,048 / £14,112 / +£936.
- Updated: 2026-12-26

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
