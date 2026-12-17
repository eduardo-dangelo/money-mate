import type { Ionicons } from '@expo/vector-icons';
import { categoriseMerchant, isEnergy } from '../domain/merchants';

export type SpendIconName = keyof typeof Ionicons.glyphMap;

/** Ionicons glyph for a merchant / place label (same set as elsewhere in the app). */
export function iconForSpendLabel(label: string): SpendIconName {
  if (isEnergy(label)) return 'flash-outline';
  const category = categoriseMerchant(label, 'out');
  return iconForCategoryKey(category);
}

/** Ionicons glyph for a spending category bucket. */
export function iconForCategoryKey(key: string): SpendIconName {
  if (key === 'essentials') return 'basket-outline';
  if (key === 'agreements') return 'document-text-outline';
  if (key === 'subscriptions') return 'play-circle-outline';
  if (key === 'everyday') return 'cafe-outline';
  return 'storefront-outline';
}
