import type { AccountHint, BalanceAnchorInput } from '../domain/engine/accounts';
import type { AccountType, Connection } from '../domain/types';
import type { OBReadTransaction6 } from '../ingest/openBanking';
import monzoOpenBanking from '../../mock-data/monzo-open-banking.json';
import revolutOpenBanking from '../../mock-data/revolut-open-banking.json';
import natwestOpenBanking from '../../mock-data/natwest-open-banking.json';
import natwestRewardCardOpenBanking from '../../mock-data/natwest-reward-card-open-banking.json';
import amexOpenBanking from '../../mock-data/amex-open-banking.json';

/** Bundled Open Banking mock files the sample chooser can load. Add another bank by appending here. */
export type OpenBankingSampleFile = {
  connection: Connection;
  account: {
    AccountId: string;
    provider: string;
    name: string | null;
    mask: string | null;
    type: AccountType;
    Nickname?: string;
    openingBalance?: string;
    openingBalanceDate?: string;
  };
  /** Absolute balances that override the adapter walk, used when a statement month is missing. */
  balanceAnchors?: BalanceAnchorInput[];
  source: {
    filename: string;
    adapter: string;
    transactionCount: number;
    fromDate: string;
    toDate: string;
  };
  transactions: OBReadTransaction6;
};

export type OpenBankingSample = {
  id: string;
  title: string;
  body: string;
  file: OpenBankingSampleFile | null;
};

/** John Doe sample data group: one slot per bank. Null file = reserved until a mock JSON exists. */
export const OPEN_BANKING_SAMPLES: OpenBankingSample[] = [
  {
    id: 'monzo',
    title: 'Monzo Open Banking',
    body: 'Mock live connection · 161 transactions from 29 Sep 2025, opening balance £285.93.',
    file: monzoOpenBanking as OpenBankingSampleFile,
  },
  {
    id: 'revolut',
    title: 'Revolut savings',
    body: 'Mock live connection · 482 transactions from 11 Sep 2025, opening balance £0.00.',
    file: revolutOpenBanking as OpenBankingSampleFile,
  },
  {
    id: 'natwest',
    title: 'NatWest Reward',
    body: 'Mock live connection · 256 transactions from 12 Sep 2025 to 24 Dec 2026, opening balance £8,849.77.',
    file: natwestOpenBanking as OpenBankingSampleFile,
  },
  {
    id: 'natwest-reward-card',
    title: 'NatWest Reward card',
    body: 'Mock live connection · 429 transactions from 15 Aug 2025 to 12 Dec 2026, opening balance owed £2,385.62.',
    file: natwestRewardCardOpenBanking as OpenBankingSampleFile,
  },
  {
    id: 'amex',
    title: 'Amex',
    body: 'Mock live connection · 1218 transactions from 1 Oct 2025 to 23 Dec 2026, opening balance owed £0.00.',
    file: amexOpenBanking as OpenBankingSampleFile,
  },
];

export function openBankingSampleById(id: string): OpenBankingSample | undefined {
  return OPEN_BANKING_SAMPLES.find((sample) => sample.id === id);
}

export function loadedOpenBankingSamples(): (OpenBankingSample & { file: OpenBankingSampleFile })[] {
  return OPEN_BANKING_SAMPLES.filter((sample): sample is OpenBankingSample & { file: OpenBankingSampleFile } => sample.file !== null);
}

export function accountHintFromSample(file: OpenBankingSampleFile): AccountHint {
  return {
    provider: file.account.provider,
    name: file.account.name,
    mask: file.account.mask,
    type: file.account.type,
  };
}
