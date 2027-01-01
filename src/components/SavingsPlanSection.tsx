import { Ionicons } from '@expo/vector-icons';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Easing } from 'react-native-reanimated';
import { ProjectionCard } from './ProjectionCard';
import { SlotMachineNumber } from './SlotMachineNumber';
import { StandingOrdersCard } from './StandingOrdersCard';
import { Reveal } from './StaggerEnter';
import { TripPlannerCard } from './TripPlannerCard';
import { Card, HighlightPressable, titleIconButtonStyle } from './ui';
import { useLedger } from '../data/LedgerContext';
import { analysisWindow, isIncome, isSpending } from '../domain/engine/analysis';
import { saveSimulation, simpleSpendingLimit, suggestedSavingsTarget } from '../domain/engine/budget';
import { buildAverages, type Granularity } from '../domain/engine/averages';
import { formatGBP, gbp } from '../domain/money';
import { fonts } from '../theme/fonts';
import { colors } from '../theme/tokens';

const SLIDER_MAX = 1000;
const SLIDER_STEP = 10;
/** Matches `saveSimulation` factors in budget.ts. */
const WEEK_FACTOR = 4.33;
const DAY_FACTOR = 30.4;

function scaleMonthly(monthlyPence: number, granularity: Granularity): number {
  if (granularity === 'day') return Math.round(monthlyPence / DAY_FACTOR);
  if (granularity === 'week') return Math.round(monthlyPence / WEEK_FACTOR);
  if (granularity === 'year') return monthlyPence * 12;
  return monthlyPence;
}

function periodSuffix(granularity: Granularity): string {
  if (granularity === 'day') return '/d';
  if (granularity === 'week') return '/w';
  if (granularity === 'year') return '/y';
  return '/m';
}

/** Bumped to 1 by Snapshot once the calculator card scrolls ≥80% into view. */
const EntrancePlayIdContext = createContext(0);

/** Savings calculator + trip planner + projection for the unified Snapshot scroll. */
export function SavingsPlanSection({
  currentBalancePence,
  entrancePlayId = 0,
  onCalculatorReveal,
}: {
  currentBalancePence: number;
  entrancePlayId?: number;
  onCalculatorReveal?: () => void;
}) {
  const { ledger, asOfISO, updateSettings } = useLedger();
  const [granularity, setGranularity] = useState<Granularity>('month');
  const [draftPounds, setDraftPounds] = useState<number | null>(null);
  /** Continuous pounds while dragging; figures round to the nearest £1 until release. */
  const [livePounds, setLivePounds] = useState<number | null>(null);
  const monthlyAverages = useMemo(() => buildAverages(ledger, asOfISO, 'month'), [asOfISO, ledger]);
  const monthExtremes = useMemo(() => {
    const window = analysisWindow(ledger, asOfISO);
    if (window.months.length === 0) {
      return { bestLeftoverPence: monthlyAverages.leftoverPence, worstSpendLeftoverPence: monthlyAverages.leftoverPence };
    }
    const perMonth = window.months.map((month) => {
      let income = 0;
      let spending = 0;
      for (const tx of ledger.transactions) {
        if (!tx.date.startsWith(month)) continue;
        if (isIncome(tx)) income += tx.amount;
        else if (isSpending(tx)) spending += tx.amount;
      }
      return { spending, leftover: income - spending };
    });
    const best = perMonth.reduce((a, b) => (b.leftover > a.leftover ? b : a));
    const mostSpent = perMonth.reduce((a, b) => (b.spending > a.spending ? b : a));
    return { bestLeftoverPence: best.leftover, worstSpendLeftoverPence: mostSpent.leftover };
  }, [asOfISO, ledger, monthlyAverages.leftoverPence]);
  const displayAverages = useMemo(
    () => (granularity === 'month' ? monthlyAverages : buildAverages(ledger, asOfISO, granularity)),
    [asOfISO, granularity, ledger, monthlyAverages],
  );
  const suggested = useMemo(
    () =>
      suggestedSavingsTarget(
        monthlyAverages.leftoverPence,
        monthlyAverages.incomePence,
        monthlyAverages.categories.find((item) => item.key === 'essentials')?.amountPence ?? 0,
      ),
    [monthlyAverages],
  );
  const stored = ledger.settings.savingsTargetMonthly;
  const committedPounds =
    draftPounds !== null
      ? draftPounds
      : ledger.settings.savingsTargetSetByUser && stored !== null
        ? Math.round(stored / 100)
        : Math.round(suggested / 100);
  const displayPounds = livePounds !== null ? Math.round(livePounds) : committedPounds;
  const monthlySave = gbp(displayPounds);
  const scaledSave = scaleMonthly(monthlySave, granularity);
  const displayLimit = simpleSpendingLimit(displayAverages.incomePence, scaledSave);
  const unit = periodSuffix(granularity);
  const everyday =
    (monthlyAverages.categories.find((item) => item.key === 'everyday')?.amountPence ?? 0) +
    (monthlyAverages.categories.find((item) => item.key === 'subscriptions')?.amountPence ?? 0);
  const primary = useMemo(
    () =>
      saveSimulation(
        monthlyAverages.incomePence,
        monthlyAverages.categories.find((item) => item.key === 'essentials')?.amountPence ?? 0,
        monthlyAverages.categories.find((item) => item.key === 'agreements')?.amountPence ?? 0,
        everyday,
        monthlyAverages.leftoverPence,
        monthlySave,
        `£${displayPounds}`,
      ),
    [displayPounds, everyday, monthlyAverages, monthlySave],
  );

  const commitSave = useCallback(
    (pounds: number) => {
      const snapped = snapPounds(pounds);
      setLivePounds(null);
      setDraftPounds(snapped);
      updateSettings({ savingsTargetMonthly: gbp(snapped), savingsTargetSetByUser: true });
    },
    [updateSettings],
  );

  if (ledger.documents.length === 0 && ledger.connections.length === 0) return null;

  return (
    <EntrancePlayIdContext.Provider value={entrancePlayId}>
      <View style={styles.stack}>
        <Reveal>
          <ProjectionCard
            asOfISO={asOfISO}
            bestMonthLeftoverPence={monthExtremes.bestLeftoverPence}
            currentBalancePence={currentBalancePence}
            monthlyLeftoverPence={monthlyAverages.leftoverPence}
            worstMonthLeftoverPence={monthExtremes.worstSpendLeftoverPence}
          />
        </Reveal>

        <StandingOrdersCard />

        <Reveal onReveal={onCalculatorReveal}>
          <Card>
            <View style={styles.cardHead}>
              <View style={styles.titleRow}>
                <Ionicons color={colors.lavender} name="wallet-outline" size={18} />
                <Text style={styles.cardTitle}>Savings calculator</Text>
              </View>
              <HighlightPressable
                accessibilityLabel="Savings calculator tip"
                accessibilityRole="button"
                onPress={() => {}}
                style={titleIconButtonStyle}
              >
                <Ionicons color={colors.muted} name="information-circle-outline" size={20} />
              </HighlightPressable>
            </View>

            <View style={styles.filters}>
              {(['day', 'week', 'month', 'year'] as const).map((option) => (
                <Pressable
                  key={option}
                  onPress={() => setGranularity(option)}
                  style={[styles.chip, granularity === option && styles.chipOn]}
                >
                  <Text style={[styles.chipText, granularity === option && styles.chipTextOn]}>
                    {option === 'day' ? 'Day' : option === 'week' ? 'Week' : option === 'month' ? 'Month' : 'Year'}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.figures}>
              <View style={styles.figurePair}>
                <View style={styles.figure}>
                  <Text style={styles.figureLead}>Put aside</Text>
                  <RollingAmount color={colors.mint} pence={scaledSave} suffix={unit} />
                  <CompareHint averagePence={displayAverages.leftoverPence} favorAbove targetPence={scaledSave} />
                </View>
                <View style={styles.figure}>
                  <Text style={styles.figureLead}>Spending limit</Text>
                  <RollingAmount pence={displayLimit} suffix={unit} />
                  <CompareHint averagePence={displayAverages.spendingPence} favorAbove targetPence={displayLimit} />
                </View>
              </View>
              <View style={styles.figure}>
                <Text style={styles.figureLead}>A week</Text>
                <RollingAmount fontSize={28} pence={primary.weeklyPence} />
                <CompareHint
                  averagePence={Math.round(monthlyAverages.spendingPence / WEEK_FACTOR)}
                  favorAbove
                  targetPence={primary.weeklyPence}
                />
              </View>
            </View>

            {/* Keep note mounted until commit so the track frame does not jump mid-drag. */}
            {!ledger.settings.savingsTargetSetByUser ? (
              <Text style={styles.suggestNote}>
                Suggested from your surplus — move the slider when you’re ready to set your own target.
              </Text>
            ) : null}
            <SaveSlider
              markerPounds={Math.round(monthlyAverages.leftoverPence / 100)}
              onCommit={commitSave}
              onDrag={setLivePounds}
              value={livePounds ?? committedPounds}
            />
          </Card>
        </Reveal>

        <Reveal>
          <TripPlannerCard />
        </Reveal>
      </View>
    </EntrancePlayIdContext.Provider>
  );
}

const SLIDER_HIT_HEIGHT = 44;
const SLIDER_THUMB_SIZE = 24;
const SLIDER_MARKER_WIDTH = 2;
const SLIDER_MARKER_HEIGHT = 18;

const ROLL_MS = 160;
const ROLL_STAGGER_MS = 12;
const ROLL_EASE = Easing.bezier(0.2, 0.7, 0.2, 1);
/** Entrance settle — matches the Averages / Totals cards on Snapshot. */
const ENTRANCE_MS = 650;
const ENTRANCE_STAGGER_MS = 25;
const ENTRANCE_SETTLE_STEPS = 2;
const ENTRANCE_EASE = Easing.bezier(0.02, 0.0, 0.01, 1);

/** Jumps larger than this (£10) swap instantly instead of rolling. */
const ROLL_MAX_JUMP_PENCE = 1000;

/** Percent chips skip the roll when the % moves by more than this many points. */
const ROLL_MAX_JUMP_PCT = 10;

/**
 * Number that rolls only the changed digits on small steps; jumps above `maxJump`
 * (in the same units as `value`) snap. Defaults to a £ amount from pence.
 */
function RollingAmount({
  pence,
  text = formatGBP(pence),
  maxJump = ROLL_MAX_JUMP_PENCE,
  color = colors.pearl,
  fontSize = 36,
  fontFamily = fonts.hero,
  suffix,
}: {
  /** Numeric value compared against `maxJump` (pence for £, points for %). */
  pence: number;
  text?: string;
  maxJump?: number;
  color?: string;
  fontSize?: number;
  fontFamily?: string;
  suffix?: string;
}) {
  const entrancePlayId = useContext(EntrancePlayIdContext);
  const [roll, setRoll] = useState({ pence, text, playId: 0, entrancePlayId, entrance: false });
  if (roll.entrancePlayId !== entrancePlayId) {
    // Full entrance roll of every digit once the card becomes visible.
    setRoll({ pence, text, playId: roll.playId + 1, entrancePlayId, entrance: entrancePlayId > 0 });
  } else if (roll.text !== text) {
    const smallStep = Math.abs(pence - roll.pence) <= maxJump;
    setRoll({ ...roll, pence, text, playId: smallStep ? roll.playId + 1 : roll.playId, entrance: false });
  }
  const entrance = roll.entrance;
  return (
    <SlotMachineNumber
      changedOnly={!entrance}
      color={color}
      durationMs={entrance ? ENTRANCE_MS : ROLL_MS}
      easing={entrance ? ENTRANCE_EASE : ROLL_EASE}
      fitToWidth
      fontFamily={fontFamily}
      fontSize={fontSize}
      playId={roll.playId}
      settleSteps={entrance ? ENTRANCE_SETTLE_STEPS : 1}
      spins={0}
      staggerMs={entrance ? ENTRANCE_STAGGER_MS : ROLL_STAGGER_MS}
      suffix={suffix}
      suffixMuted={Boolean(suffix)}
      text={text}
    />
  );
}

function snapPounds(pounds: number): number {
  return Math.round(Math.min(Math.max(pounds, 0), SLIDER_MAX) / SLIDER_STEP) * SLIDER_STEP;
}

/**
 * Stock-style comparison under a figure: signed £ gap vs avg + tinted % chip with caret.
 * `favorAbove` — when true, above average is mint (good); below is coral (bad).
 */
function CompareHint({
  averagePence,
  targetPence,
  favorAbove,
}: {
  averagePence: number;
  targetPence: number;
  favorAbove: boolean;
}) {
  if (averagePence === 0 && targetPence === 0) {
    return <Text style={styles.compareMuted}>No average yet</Text>;
  }
  const gapPence = targetPence - averagePence;
  const gapAmount =
    gapPence === 0 ? '£0' : `${gapPence > 0 ? '+' : '−'}${formatGBP(Math.abs(gapPence))}`;
  const gap = (
    <RollingAmount color={colors.muted} fontFamily={fonts.body} fontSize={12} pence={gapPence} text={gapAmount} />
  );

  if (averagePence === 0) {
    return (
      <View style={styles.compareRow}>
        {gap}
        <Text style={styles.compareAvgSuffix}>avg</Text>
        <View style={[styles.compareChip, styles.compareChipUp]}>
          <Ionicons color={colors.mint} name="caret-up" size={12} />
          <Text style={styles.comparePctUp}>new</Text>
        </View>
      </View>
    );
  }
  const pct = Math.round((gapPence / Math.abs(averagePence)) * 100);
  const above = pct > 0;
  const favorable = favorAbove ? above : !above;
  const pctColor = pct === 0 ? colors.muted : favorable ? colors.mint : colors.coral;
  return (
    <View style={styles.compareRow}>
      {gap}
      <Text style={styles.compareAvgSuffix}>avg</Text>
      <View
        style={[
          styles.compareChip,
          pct === 0 ? null : favorable ? styles.compareChipUp : styles.compareChipDown,
        ]}
      >
        {pct === 0 ? null : (
          <Ionicons color={pctColor} name={above ? 'caret-up' : 'caret-down'} size={12} />
        )}
        <RollingAmount
          color={pctColor}
          fontFamily={fonts.semibold}
          fontSize={12}
          maxJump={ROLL_MAX_JUMP_PCT}
          pence={pct}
          text={`${Math.abs(pct)}%`}
        />
      </View>
    </View>
  );
}

type TrackFrame = { left: number; width: number };

/**
 * One drag session: lock the track’s window frame on grant, derive value only from
 * absolute page X (clamped to that frame), ignore which child is under the finger,
 * and commit the £10 snap on release only.
 */
function SaveSlider({
  value,
  markerPounds,
  onDrag,
  onCommit,
}: {
  value: number;
  /** Current average leftover (£) — tick on the track; omitted when outside 0…max. */
  markerPounds: number;
  onDrag: (pounds: number) => void;
  onCommit: (pounds: number) => void;
}) {
  const [width, setWidth] = useState(0);
  const trackRef = useRef<View>(null);
  /** Latest laid-out frame (idle). */
  const layoutFrameRef = useRef<TrackFrame>({ left: 0, width: 0 });
  /** Frame frozen for the active drag — never rewritten by layout mid-session. */
  const sessionFrameRef = useRef<TrackFrame | null>(null);
  const dragPoundsRef = useRef<number | null>(null);
  const lastPageXRef = useRef(0);
  const onDragRef = useRef(onDrag);
  const onCommitRef = useRef(onCommit);
  useEffect(() => {
    onDragRef.current = onDrag;
    onCommitRef.current = onCommit;
  }, [onCommit, onDrag]);

  const ratio = Math.min(Math.max(value / SLIDER_MAX, 0), 1);
  const showMarker = markerPounds >= 0 && markerPounds <= SLIDER_MAX;
  const markerLeft =
    width <= 0 || !showMarker
      ? 0
      : (markerPounds / SLIDER_MAX) * width - SLIDER_MARKER_WIDTH / 2;

  const applyPageX = useCallback((pageX: number) => {
    lastPageXRef.current = pageX;
    const frame = sessionFrameRef.current ?? layoutFrameRef.current;
    if (frame.width <= 0) return;
    const localX = Math.min(Math.max(pageX - frame.left, 0), frame.width);
    const pounds = (localX / frame.width) * SLIDER_MAX;
    dragPoundsRef.current = pounds;
    onDragRef.current(pounds);
  }, []);

  const beginSession = useCallback(
    (pageX: number) => {
      lastPageXRef.current = pageX;
      // Use the last known layout immediately so the first frame is not zero/stale.
      sessionFrameRef.current = { ...layoutFrameRef.current };
      applyPageX(pageX);
      // Refresh window coords once (scroll offset / first layout), then re-apply.
      trackRef.current?.measureInWindow((x, _y, w) => {
        if (w <= 0) return;
        const frame = { left: x, width: w };
        layoutFrameRef.current = frame;
        if (sessionFrameRef.current) sessionFrameRef.current = frame;
        setWidth(w);
        applyPageX(lastPageXRef.current);
      });
    },
    [applyPageX],
  );

  const endSession = useCallback(() => {
    const pounds = dragPoundsRef.current;
    sessionFrameRef.current = null;
    dragPoundsRef.current = null;
    if (pounds === null) return;
    onCommitRef.current(pounds);
  }, []);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(0)
        .maxPointers(1)
        .runOnJS(true)
        // Gesture callbacks run on touch, after render.
        // eslint-disable-next-line react-hooks/refs
        .onBegin((event) => beginSession(event.absoluteX))
        // eslint-disable-next-line react-hooks/refs
        .onUpdate((event) => applyPageX(event.absoluteX))
        // eslint-disable-next-line react-hooks/refs
        .onFinalize(() => endSession()),
    [applyPageX, beginSession, endSession],
  );

  const thumbLeft =
    width <= 0 ? 0 : Math.min(Math.max(ratio * width - SLIDER_THUMB_SIZE / 2, 0), width - SLIDER_THUMB_SIZE);

  return (
    <View style={styles.sliderWrap}>
      <GestureDetector gesture={pan}>
        <View
          collapsable={false}
          onLayout={(event: LayoutChangeEvent) => {
            const nextWidth = event.nativeEvent.layout.width;
            // Never rewrite the frozen session frame — that is what caused mid-drag jumps
            // when the suggest note or figures reflowed the track.
            if (sessionFrameRef.current) {
              setWidth(nextWidth);
              return;
            }
            layoutFrameRef.current = { ...layoutFrameRef.current, width: nextWidth };
            setWidth(nextWidth);
            trackRef.current?.measureInWindow((x, _y, w) => {
              if (sessionFrameRef.current || w <= 0) return;
              layoutFrameRef.current = { left: x, width: w };
              setWidth(w);
            });
          }}
          ref={trackRef}
          style={styles.slider}
        >
          <View pointerEvents="none" style={styles.sliderTrack}>
            <View style={[styles.sliderFill, { width: `${ratio * 100}%` }]} />
          </View>
          {showMarker && width > 0 ? (
            <View
              accessibilityElementsHidden
              importantForAccessibility="no"
              pointerEvents="none"
              style={[styles.sliderMarker, { left: markerLeft }]}
            />
          ) : null}
          <View pointerEvents="none" style={[styles.sliderThumb, { left: thumbLeft }]} />
        </View>
      </GestureDetector>
      <View style={styles.sliderLabels}>
        <Text style={styles.sliderLabel}>£0</Text>
        <Text style={styles.sliderLabel}>£1,000</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 14 },
  cardHead: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  titleRow: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 8, paddingRight: 8 },
  cardTitle: { color: colors.pearl, flexShrink: 1, fontFamily: fonts.display, fontSize: 18 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  chip: {
    backgroundColor: colors.card,
    borderColor: colors.hairline,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipOn: { backgroundColor: colors.inset, borderColor: colors.violet },
  chipText: { color: colors.muted, fontFamily: fonts.medium, fontSize: 13 },
  chipTextOn: { color: colors.pearl },
  figures: { gap: 18, marginTop: 4 },
  figurePair: { flexDirection: 'row', gap: 16 },
  figure: { flex: 1, gap: 2 },
  figureLead: { color: colors.muted, fontFamily: fonts.body, fontSize: 14 },
  figureAmountRow: { alignItems: 'baseline', flexDirection: 'row' },
  figurePeriod: {
    color: colors.muted,
    fontFamily: fonts.body,
    fontSize: 14,
    marginLeft: 4,
    opacity: 0.55,
  },
  compareRow: { alignItems: 'center', flexDirection: 'row', gap: 4, marginTop: 4 },
  compareMuted: { color: colors.muted, fontFamily: fonts.body, fontSize: 12, fontVariant: ['tabular-nums'] },
  compareAvgSuffix: { color: colors.muted, fontFamily: fonts.body, fontSize: 12 },
  compareChip: {
    alignItems: 'center',
    backgroundColor: colors.inset,
    borderRadius: 6,
    flexDirection: 'row',
    gap: 1,
    justifyContent: 'flex-start',
    marginLeft: 2,
    minWidth: 44,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  compareChipUp: { backgroundColor: colors.mintTint },
  compareChipDown: { backgroundColor: 'rgba(240, 122, 122, 0.12)' },
  comparePctUp: { color: colors.mint, fontFamily: fonts.semibold, fontSize: 12 },
  suggestNote: { color: colors.muted, fontFamily: fonts.body, fontSize: 12, lineHeight: 17, marginBottom: 4, marginTop: 12 },
  sliderWrap: { marginTop: 8 },
  slider: { height: SLIDER_HIT_HEIGHT, justifyContent: 'center' },
  sliderTrack: { backgroundColor: colors.inset, borderRadius: 999, height: 8, overflow: 'hidden' },
  sliderFill: { backgroundColor: colors.violet, height: '100%' },
  sliderMarker: {
    backgroundColor: colors.lavender,
    borderRadius: 1,
    height: SLIDER_MARKER_HEIGHT,
    opacity: 0.85,
    position: 'absolute',
    top: (SLIDER_HIT_HEIGHT - SLIDER_MARKER_HEIGHT) / 2,
    width: SLIDER_MARKER_WIDTH,
  },
  sliderThumb: {
    backgroundColor: colors.pearl,
    borderRadius: SLIDER_THUMB_SIZE / 2,
    height: SLIDER_THUMB_SIZE,
    position: 'absolute',
    top: (SLIDER_HIT_HEIGHT - SLIDER_THUMB_SIZE) / 2,
    width: SLIDER_THUMB_SIZE,
  },
  sliderLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  sliderLabel: { color: colors.muted, fontFamily: fonts.medium, fontSize: 12 },
});
