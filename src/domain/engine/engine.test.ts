import { buildOnTrackLedger, buildTightLedger } from '../../data/sample';
import { formatGBP, monthlyInterestPence } from '../money';
import { prepareLedger } from './prepare';
import { projectCashflow } from './projection';
import { buildSnapshot } from './snapshot';

const AS_OF = '2026-12-16';
const MONTH = '2026-12';

describe('snapshot reconciliation', () => {
  test('on-track December matches the locked figures', () => {
    const ledger = buildOnTrackLedger(AS_OF);
    const snapshot = buildSnapshot(ledger, MONTH, AS_OF);

    expect(snapshot.comingIn).toBe(248000);
    expect(snapshot.essentials).toBe(154000);
    expect(snapshot.agreements).toBe(38800);
    expect(snapshot.everyday).toBe(24000);
    expect(snapshot.essentials + snapshot.agreements + snapshot.everyday).toBe(snapshot.goingOut);
    expect(snapshot.comingIn - snapshot.goingOut).toBe(snapshot.surplus);
    expect(snapshot.surplus).toBe(31200);
    expect(snapshot.onTrack).toBe(true);
    expect(snapshot.daysUntilPayday).toBe(12);
    expect(snapshot.dailyAllowance).toBe(2600);
    expect(snapshot.comingUp.map((item) => item.provider)).toEqual(['Black Horse', 'Barclaycard', 'Octopus Energy']);
    expect(snapshot.comingUp[0].detail).toBe('16 Dec · 14 mo left');
    expect(snapshot.comingUp[2].priceDeltaMonthly).toBeNull();
  });

  test('daily allowance follows the real clock', () => {
    const ledger = buildOnTrackLedger('2026-12-12');
    const snapshot = buildSnapshot(ledger, MONTH, '2026-12-12');
    expect(snapshot.daysUntilPayday).toBe(16);
    expect(snapshot.dailyAllowance).toBe(Math.round(31200 / 16));
  });

  test('tight month is a £65 gap with an energy jump', () => {
    const ledger = buildTightLedger('2026-12-12');
    const snapshot = buildSnapshot(ledger, MONTH, '2026-12-12');

    expect(snapshot.comingIn).toBe(210000);
    expect(snapshot.goingOut).toBe(216500);
    expect(snapshot.essentials + snapshot.agreements + snapshot.everyday).toBe(snapshot.goingOut);
    expect(snapshot.comingIn - snapshot.goingOut).toBe(snapshot.surplus);
    expect(snapshot.surplus).toBe(-6500);
    expect(snapshot.onTrack).toBe(false);
    expect(snapshot.essentials).toBe(154000);
    expect(snapshot.agreements).toBe(38800);
    expect(snapshot.everyday).toBe(23700);
    const octopus = ledger.agreements.find((item) => item.provider === 'Octopus Energy');
    expect(octopus?.priceDeltaMonthly).toBe(2800);
    expect(snapshot.comingUp.find((item) => item.provider === 'Octopus Energy')?.amount).toBe(14000);
  });
});

describe('projection reconciliation', () => {
  test('active tweaks times months equal the chart delta', () => {
    const ledger = buildOnTrackLedger(AS_OF);
    const six = projectCashflow(ledger, 6, AS_OF);
    const three = projectCashflow(ledger, 3, AS_OF);

    expect(ledger.tweaks.map((tweak) => tweak.monthlySaving)).toEqual([7800, 4000, 2200]);
    expect(six.activeMonthlySaving).toBe(14000);
    expect(six.improvedBy).toBe(84000);
    expect(six.baselineEnd).toBe(18000);
    expect(six.tweakedEnd).toBe(102000);
    expect(six.tweakedEnd).toBe(six.baselineEnd + six.improvedBy);
    expect(six.targetLabel).toBe('May');
    expect(three.improvedBy).toBe(42000);
    expect(three.targetLabel).toBe('Feb');
    expect(three.tweakedEnd).toBe(three.baselineEnd + three.improvedBy);

    const quiet = prepareLedger(
      { ...ledger, tweaks: ledger.tweaks.map((tweak) => ({ ...tweak, isActive: tweak.category !== 'subscriptions' })) },
      AS_OF,
    );
    const toggled = projectCashflow(quiet, 6, AS_OF);
    expect(toggled.activeMonthlySaving).toBe(6200);
    expect(toggled.improvedBy).toBe(6200 * 6);
    expect(toggled.tweakedEnd).toBe(toggled.baselineEnd + toggled.improvedBy);
  });

  test('card interest is balance times APR over 12', () => {
    expect(monthlyInterestPence(192771, 0.249)).toBe(4000);
    const ledger = buildOnTrackLedger(AS_OF);
    const card = ledger.tweaks.find((tweak) => tweak.category === 'credit_card');
    expect(card?.monthlySaving).toBe(4000);
    expect(card?.description).toContain('24.9%');
  });

  test('an uploaded month grows a baseline from its own net', () => {
    const uploaded = prepareLedger(
      {
        ...buildOnTrackLedger(AS_OF),
        projection: { openingBalancePence: 0, structuralNetPence: 0 },
        tweaks: [],
      },
      AS_OF,
    );
    expect(uploaded.projection.openingBalancePence).toBeGreaterThan(0);
    const forecast = projectCashflow(uploaded, 6, AS_OF);
    expect(forecast.tweakedEnd).toBe(forecast.baselineEnd + forecast.improvedBy);
  });

  test('tight month offers two ways, and the copy stays kind', () => {
    const ledger = buildTightLedger(AS_OF);
    expect(ledger.tweaks).toHaveLength(2);
    const blob = JSON.stringify(ledger.tweaks).toLowerCase();
    expect(blob).not.toContain('overspent');
    expect(formatGBP(6500)).toBe('£65');
  });
});
