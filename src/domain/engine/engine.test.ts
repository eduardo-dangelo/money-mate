import { buildSampleLedger, expectedMonthNets } from '../../data/sample';
import { formatGBP, gbp, monthlyInterestPence } from '../money';
import { defaultSettings, type Document, type Ledger, type Transaction } from '../types';
import { suggestedSavingsTarget, saveSimulation, simpleSpendingLimit, spendingLimit } from './budget';
import { buildFuMoney } from './fuMoney';
import { buildHealth } from './health';
import { buildAverages } from './averages';
import { buildPeriodTotals } from './totalsPeriod';
import { prepareLedger } from './prepare';
import { projectCashflow } from './projection';
import { buildSnapshot } from './snapshot';
import { buildTrends } from './trends';
import { buildBalanceSeries } from './balanceSeries';

const AS_OF = '2026-12-16';
const MONTH = '2026-12';

function tx(
  id: string,
  documentId: string,
  date: string,
  merchant: string,
  amount: number,
  category: Transaction['category'],
  direction: Transaction['direction'] = 'out',
): Transaction {
  return {
    id,
    documentId,
    accountId: null,
    date,
    merchant,
    amount,
    category,
    direction,
    isRecurring: false,
    isTransfer: category === 'transfer',
    transferPairId: null,
  };
}

function document(id: string, filename: string): Document {
  return {
    id,
    filename,
    fileType: 'sample',
    documentType: filename.toLowerCase().includes('card') ? 'credit_card' : 'bank_statement',
    parserSource: 'deterministic',
    uploadedAt: '2026-12-12T09:00:00.000Z',
    status: 'ready',
    summaryLabel: '',
    recordCount: 0,
    periodStart: null,
    periodEnd: null,
    accountId: null,
    localUri: null,
    readAt: null,
  };
}

function fixtureLedger(): Ledger {
  const bank = 'doc-bank';
  const card = 'doc-card';
  const transactions: Transaction[] = [
    tx('pay', bank, '2026-12-01', 'Employer payroll', gbp(2480), 'income', 'in'),
    tx('rent', bank, '2026-12-02', 'Rent', gbp(1100), 'essentials'),
    tx('virgin', bank, '2026-12-03', 'Virgin Media', gbp(47), 'essentials'),
    tx('tesco', bank, '2026-12-04', 'Tesco', gbp(180), 'essentials'),
    tx('sains', bank, '2026-12-06', "Sainsbury's", gbp(73), 'essentials'),
    tx('tfl', bank, '2026-12-08', 'TfL', gbp(90), 'essentials'),
    tx('water', bank, '2026-12-05', 'Thames Water', gbp(50), 'essentials'),
    tx('horse', bank, '2026-12-16', 'Black Horse', gbp(189), 'agreements'),
    tx('octopus', bank, '2026-12-22', 'Octopus Energy', gbp(112), 'agreements'),
    tx('klarna', bank, '2026-12-04', 'Klarna', gbp(39), 'agreements'),
    tx('card', card, '2026-12-20', 'Barclaycard', gbp(48), 'agreements'),
    tx('gym', bank, '2026-12-01', 'PureGym', gbp(32), 'everyday'),
    tx('adobe', bank, '2026-12-02', 'Adobe', gbp(28), 'everyday'),
    tx('audible', bank, '2026-12-03', 'Audible', gbp(18), 'everyday'),
    tx('pret', bank, '2026-12-07', 'Pret', gbp(24), 'everyday'),
    tx('amazon', bank, '2026-12-09', 'Amazon', gbp(45), 'everyday'),
    tx('uber', bank, '2026-12-11', 'Uber', gbp(28), 'everyday'),
    tx('cinema', bank, '2026-12-13', 'Cinema', gbp(18), 'everyday'),
    tx('deliveroo', bank, '2026-12-15', 'Deliveroo', gbp(47), 'everyday'),
    ...['2026-09', '2026-10', '2026-11'].flatMap((month) => [
      tx(`v-${month}`, bank, `${month}-02`, 'Virgin Media', gbp(40), 'essentials'),
      tx(`h-${month}`, bank, `${month}-02`, 'Black Horse', gbp(189), 'agreements'),
      tx(`o-${month}`, bank, `${month}-02`, 'Octopus Energy', gbp(112), 'agreements'),
      tx(`k-${month}`, bank, `${month}-02`, 'Klarna', gbp(39), 'agreements'),
      tx(`c-${month}`, card, `${month}-02`, 'Barclaycard', gbp(48), 'agreements'),
      tx(`g-${month}`, bank, `${month}-02`, 'PureGym', gbp(32), 'everyday'),
      tx(`a-${month}`, bank, `${month}-02`, 'Adobe', gbp(28), 'everyday'),
      tx(`au-${month}`, bank, `${month}-02`, 'Audible', gbp(18), 'everyday'),
    ]),
  ];

  return prepareLedger(
    {
      version: 1,
      profile: { displayName: 'Sam', paydayDay: 28, savingsPotPence: gbp(3080) },
      projection: { openingBalancePence: gbp(300), structuralNetPence: gbp(-20) },
      documents: [document(bank, 'Monzo_Dec_2026.pdf'), document(card, 'Barclaycard_Statement.pdf')],
      transactions,
      agreements: [
        {
          id: 'agr-horse',
          documentId: bank,
          provider: 'Black Horse',
          type: 'car_finance',
          balance: gbp(189) * 14,
          monthlyPayment: gbp(189),
          apr: 0.089,
          monthsLeft: 14,
          nextDueDate: '2026-12-16',
          priceDeltaMonthly: null,
        },
        {
          id: 'agr-card',
          documentId: card,
          provider: 'Barclaycard',
          type: 'credit_card',
          balance: 192771,
          monthlyPayment: gbp(48),
          apr: 0.249,
          monthsLeft: null,
          nextDueDate: '2026-12-20',
          priceDeltaMonthly: null,
        },
        {
          id: 'agr-octopus',
          documentId: bank,
          provider: 'Octopus Energy',
          type: 'utility',
          balance: 0,
          monthlyPayment: gbp(112),
          apr: null,
          monthsLeft: null,
          nextDueDate: '2026-12-22',
          priceDeltaMonthly: null,
        },
      ],
      tweaks: [],
      accounts: [
        { id: 'acc-monzo', name: 'Monzo', provider: 'Monzo', type: 'current', paidFromAccountId: null, currency: 'GBP', balancePence: gbp(400) },
        { id: 'acc-save', name: 'Pot', provider: 'Monzo', type: 'savings', paidFromAccountId: null, currency: 'GBP', balancePence: gbp(3080) },
      ],
      accountBalances: [],
      investmentSnapshots: [],
      accountGroups: [],
      connections: [],
      settings: defaultSettings(),
    },
    AS_OF,
  );
}

describe('snapshot reconciliation', () => {
  test('on-track December matches the locked figures', () => {
    const ledger = fixtureLedger();
    const snapshot = buildSnapshot(ledger, MONTH, AS_OF);
    expect(snapshot.comingIn).toBe(248000);
    expect(snapshot.essentials).toBe(154000);
    expect(snapshot.agreements).toBe(38800);
    expect(snapshot.everyday).toBe(24000);
    expect(snapshot.essentials + snapshot.agreements + snapshot.everyday).toBe(snapshot.goingOut);
    expect(snapshot.surplus).toBe(31200);
    expect(snapshot.onTrack).toBe(true);
  });

  test('category bars always reconcile', () => {
    const ledger = fixtureLedger();
    const snapshot = buildSnapshot(ledger, MONTH, AS_OF);
    expect(snapshot.essentials + snapshot.agreements + snapshot.everyday).toBe(snapshot.goingOut);
  });
});

describe('projection reconciliation', () => {
  test('active tweaks times months equal the chart delta', () => {
    const ledger = fixtureLedger();
    const six = projectCashflow(ledger, 6, AS_OF);
    expect(six.improvedBy).toBe(84000);
    expect(six.tweakedEnd).toBe(six.baselineEnd + six.improvedBy);
  });

  test('card interest is balance times APR over 12', () => {
    expect(monthlyInterestPence(192771, 0.249)).toBe(4000);
  });

  test('copy stays kind', () => {
    expect(formatGBP(6500)).toBe('£65');
  });
});

describe('budget', () => {
  test('simple spending limit is income minus save', () => {
    expect(simpleSpendingLimit(gbp(2508), gbp(170))).toBe(gbp(2338));
  });

  test('suggested save is 10% above surplus rounded to £10', () => {
    expect(suggestedSavingsTarget(gbp(156), gbp(2508), gbp(1540))).toBe(gbp(170));
  });

  test('legacy limit still available', () => {
    expect(spendingLimit(gbp(2508), gbp(1500), gbp(250), gbp(250))).toBe(gbp(508));
    const sim = saveSimulation(gbp(2508), gbp(1500), gbp(250), gbp(400), gbp(156), gbp(170), 'Suggested');
    expect(sim.spendingLimitPence).toBe(gbp(2338));
    expect(sim.tone).toBe('Comfortable');
  });
});

describe('trends totals', () => {
  test('trends totals match the months', () => {
    const ledger = fixtureLedger();
    const trends = buildTrends(ledger, AS_OF);
    expect(trends.totalNet).toBe(trends.totalIn - trends.totalOut);
  });
});

describe('FU money v1.2', () => {
  test('runway uses stress-adjusted spend after income stops', () => {
    const ledger = buildSampleLedger('several_banks', AS_OF);
    const fu = buildFuMoney(ledger, AS_OF);
    expect(fu.totalBalancesPence).toBe(gbp(7165));
    expect(fu.averageMonthlySpendingPence).toBe(gbp(2352));
    expect(fu.stressAdjustedMonthlySpendingPence).toBe(Math.round(gbp(2352) * 0.9));
    expect(fu.stressSpendReductionPct).toBe(10);
    expect(fu.runwayMonths).toBe(3.4);
  });
});

describe('health score', () => {
  test('Sam several_banks is 50 Tight', () => {
    const ledger = buildSampleLedger('several_banks', AS_OF);
    const health = buildHealth(ledger, AS_OF);
    expect(health.score).toBe(50);
    expect(health.band).toBe('tight');
    expect(health.needsIncome).toBe(false);
  });
});

describe('averages and totals', () => {
  test('Sam monthly averages match the board', () => {
    const ledger = buildSampleLedger('several_banks', AS_OF);
    const averages = buildAverages(ledger, AS_OF, 'month');
    expect(averages.incomePence).toBe(gbp(2508));
    expect(averages.spendingPence).toBe(gbp(2352));
    expect(averages.leftoverPence).toBe(gbp(156));
  });

  test('Sam all-time totals match', () => {
    const ledger = buildSampleLedger('several_banks', AS_OF);
    const totals = buildPeriodTotals(ledger, AS_OF, 'all');
    expect(totals.incomePence).toBe(gbp(23340));
    expect(totals.spendingPence).toBe(gbp(24610));
    expect(totals.leftoverPence).toBe(gbp(-1345));
    expect(totals.positiveMonths).toBe(4);
    expect(totals.monthCount).toBe(6);
  });
});

describe('balance series', () => {
  test('Dec total and bank match Sam', () => {
    const ledger = buildSampleLedger('several_banks', AS_OF);
    const { points } = buildBalanceSeries(ledger, AS_OF, 'month');
    const dec = points.find((item) => item.period === '2026-12');
    expect(dec?.bankPence).toBe(gbp(3080));
    expect(dec?.totalPence).toBe(gbp(7165));
  });

  test('windowed series does not invent months before the first ledger month', () => {
    const ledger = buildSampleLedger('several_banks', AS_OF);
    const { points } = buildBalanceSeries(ledger, AS_OF, 'month', {
      fromMonth: '2026-01',
      toMonth: '2026-12',
    });
    expect(points.map((point) => point.period)).toEqual([
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
    ]);
    expect(points[0]?.period).toBe('2026-07');
  });

  test('all-time and year windows match when data starts mid-year', () => {
    const ledger = buildSampleLedger('several_banks', AS_OF);
    const allTime = buildBalanceSeries(ledger, AS_OF, 'month', {
      fromMonth: '2026-07',
      toMonth: '2026-12',
    }).points.map((point) => point.period);
    const year = buildBalanceSeries(ledger, AS_OF, 'month', {
      fromMonth: '2026-01',
      toMonth: '2026-12',
    }).points.map((point) => point.period);
    expect(year).toEqual(allTime);
  });
});

describe('sample datasets', () => {
  test.each(['one_bank', 'several_banks', 'full'] as const)('%s has mixed month nets', (preset) => {
    const ledger = buildSampleLedger(preset, AS_OF);
    const nets = expectedMonthNets();
    const positives = Object.values(nets).filter((value) => value > 0).length;
    const negatives = Object.values(nets).filter((value) => value < 0).length;
    expect(positives).toBeGreaterThanOrEqual(2);
    expect(negatives).toBeGreaterThanOrEqual(2);
    for (const month of Object.keys(nets)) {
      const snapshot = buildSnapshot(ledger, month, AS_OF);
      expect(Math.sign(snapshot.surplus)).toBe(Math.sign(nets[month]!));
    }
  });
});
