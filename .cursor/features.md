# Feature inventory

Status: `locked` = must not regress · `evolving` = still iterating

<!-- Newest first -->

### iOS native modules
- Status: evolving
- What: App launch realizes `ExpoModulesProvider` so precompiled Expo modules, including `ExpoCrypto`, register.
- Paths: `plugins/withExpoModulesProvider.js`, `app.json`, `ios/MoneyMate/AppDelegate.swift`
- Invariants: `NSStringFromClass(ExpoModulesProvider.self)` runs before `startReactNative`. The ledger can load `expo-crypto` on device.
- Updated: 2026-12-13

### iOS deployment target
- Status: evolving
- What: Pod install raises any iOS pod target below 15.1 so Xcode accepts RNSVG's filters bundle.
- Paths: `plugins/withIosDeploymentTarget.js`, `app.json`, `ios/Podfile`
- Invariants: `RNSVG-RNSVGFilters` is not left at 12.4. The app target stays 16.4. The plugin re-applies the bump on prebuild.
- Updated: 2026-12-13

### Plan
- Status: evolving
- What: 3- and 6-month cash projection with live tweak toggles and a detail sheet for each saving.
- Paths: `src/app/(tabs)/plan.tsx`, `src/components/ProjectionCard.tsx`, `src/components/TweakList.tsx`, `src/domain/engine/projection.ts`
- Invariants: Toggle updates the chart locally with no network call. `improvedBy` equals active monthly saving times the horizon. End balance equals the baseline end plus that delta.
- Updated: 2026-12-12

### Snapshot
- Status: evolving
- What: Month snapshot with an on-track hero and a tight-month hero, category bars, and upcoming bills.
- Paths: `src/app/(tabs)/index.tsx`, `src/components/HeroCard.tsx`, `src/components/MonthCard.tsx`, `src/components/ComingUpCard.tsx`
- Invariants: Essentials, agreements, and everyday sum to going out. Coming in minus going out is the hero figure. Shortfalls use warm amber and include a next step.
- Updated: 2026-12-12

### Drop in
- Status: evolving
- What: Statement upload, sample UK months, per-file delete, and delete-all from help.
- Paths: `src/app/(tabs)/drop-in.tsx`, `src/ingest/ingest.ts`, `src/data/storage.ts`, `src/data/sample.ts`
- Invariants: Files are parsed on device first. Removing a file recalculates the snapshot. Delete all wipes the encrypted ledger. The app works with no AI key.
- Updated: 2026-12-12

### Financial engine
- Status: evolving
- What: Pure pence maths for the month, recurring bills, finance agreements, tweaks, and the projection.
- Paths: `src/domain/engine/prepare.ts`, `src/domain/engine/snapshot.ts`, `src/domain/engine/tweaks.ts`, `src/domain/engine/projection.ts`
- Invariants: No LLM calls. Sample on-track month is £2,480 in, £2,168 out, £312 left. Six active months of £140 saved is £840, and the chart ends £180 versus £1,020.
- Updated: 2026-12-12

### Ingestion
- Status: evolving
- What: UK CSV adapters, PDF text extraction, merchant categories, and PII redaction before any optional AI call.
- Paths: `src/ingest/csv.ts`, `src/ingest/pdfText.ts`, `src/ingest/pii.ts`, `src/ingest/ai.ts`, `src/domain/merchants.ts`
- Invariants: Known bank headers parse without a model. Identifiers are stripped before an external call. Unreadable files fall back to a manual entry. Imports keep the last 12 months.
- Updated: 2026-12-12
