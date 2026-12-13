import type { Category, Direction } from './types';

const AGREEMENT_KEYWORDS = [
  'black horse',
  'barclaycard',
  'klarna',
  'clearpay',
  'paypal credit',
  'zilch',
  'laybuy',
  'octopus energy',
  'octopus',
  'british gas',
  'edf energy',
  'edf',
  'e.on',
  'eon next',
  'ovo energy',
  'scottish power',
  'utilita',
  'shell energy',
  'bulb energy',
];

const ESSENTIAL_KEYWORDS = [
  'tesco',
  'sainsbury',
  'asda',
  'aldi',
  'lidl',
  'morrisons',
  'waitrose',
  'co-op',
  'iceland',
  'marks & spencer',
  'rent',
  'council tax',
  'thames water',
  'severn trent',
  'anglian water',
  'united utilities',
  'tfl',
  'transport for london',
  'virgin media',
  'virginmedia',
  'bt broadband',
  'sky broadband',
  'talktalk',
  'plusnet',
  'hyperoptic',
  'community fibre',
  'vodafone broadband',
  'ee broadband',
];

const SUBSCRIPTION_KEYWORDS = [
  'puregym',
  'pure gym',
  'adobe',
  'audible',
  'netflix',
  'spotify',
  'disney+',
  'disney plus',
  'amazon prime',
  'icloud',
  'youtube premium',
  'now tv',
  'dazn',
  'dropbox',
  'microsoft 365',
];

const BROADBAND: { match: string; benchmarkPence: number }[] = [
  { match: 'virgin media', benchmarkPence: 2500 },
  { match: 'virginmedia', benchmarkPence: 2500 },
  { match: 'bt broadband', benchmarkPence: 2500 },
  { match: 'sky broadband', benchmarkPence: 2500 },
  { match: 'talktalk', benchmarkPence: 2500 },
  { match: 'plusnet', benchmarkPence: 2500 },
  { match: 'hyperoptic', benchmarkPence: 2500 },
  { match: 'community fibre', benchmarkPence: 2500 },
  { match: 'vodafone broadband', benchmarkPence: 2500 },
  { match: 'ee broadband', benchmarkPence: 2500 },
];

const ENERGY_KEYWORDS = [
  'octopus',
  'edf',
  'e.on',
  'eon',
  'ovo',
  'british gas',
  'scottish power',
  'bulb',
  'utilita',
  'shell energy',
];

export function merchantKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9+]+/g, ' ').trim();
}

export function categoriseMerchant(merchant: string, direction: Direction): Category {
  if (direction === 'in') return 'income';
  const key = merchantKey(merchant);
  if (AGREEMENT_KEYWORDS.some((word) => key.includes(word))) return 'agreements';
  if (ESSENTIAL_KEYWORDS.some((word) => key.includes(word))) return 'essentials';
  return 'everyday';
}

export function isSubscription(merchant: string): boolean {
  const key = merchantKey(merchant);
  return SUBSCRIPTION_KEYWORDS.some((word) => key.includes(word));
}

export function broadbandBenchmark(merchant: string): number | null {
  const key = merchantKey(merchant);
  const match = BROADBAND.find((item) => key.includes(item.match));
  return match ? match.benchmarkPence : null;
}

export function isEnergy(merchant: string): boolean {
  const key = merchantKey(merchant);
  return ENERGY_KEYWORDS.some((word) => key.includes(word));
}
