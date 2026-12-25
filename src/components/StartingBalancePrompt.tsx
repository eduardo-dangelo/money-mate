import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLedger } from '../data/LedgerContext';
import type { Account } from '../domain/types';
import { parsePoundsToPence } from '../domain/money';
import { fonts } from '../theme/fonts';
import { colors } from '../theme/tokens';
import { PrimaryButton } from './ui';

/**
 * Asks for an absolute starting balance when a source gave neither an opening nor a closing balance.
 * With `accountId`, opens on demand for that account (e.g. after "Not now") and calls `onClose` when done.
 */
export function StartingBalancePrompt({ accountId, onClose }: { accountId?: string; onClose?: () => void } = {}) {
  const { ledger, setStartingBalance } = useLedger();
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const account = ledger.accounts.find((item) =>
    accountId ? item.id === accountId && item.needsStartingBalance : item.needsStartingBalance && !dismissedIds.includes(item.id),
  );

  function dismiss() {
    if (account) setDismissedIds((current) => [...current, account.id]);
    onClose?.();
  }

  return (
    <Modal animationType="fade" onRequestClose={dismiss} transparent visible={Boolean(account)}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.root}>
        <Pressable accessibilityLabel="Close" onPress={dismiss} style={StyleSheet.absoluteFill} />
        {account ? (
          <View style={styles.dialog}>
            <StartingBalanceForm
              account={account}
              key={account.id}
              onDismiss={dismiss}
              onSave={(pence) => {
                setStartingBalance(account.id, pence);
                onClose?.();
              }}
            />
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}

function StartingBalanceForm({
  account,
  onDismiss,
  onSave,
}: {
  account: Account;
  onDismiss: () => void;
  onSave: (pence: number) => void;
}) {
  const [value, setValue] = useState('');
  const pence = parsePoundsToPence(value);

  return (
    <View>
      <Text style={styles.title}>We couldn’t find a starting balance</Text>
      <Text style={styles.body}>
        What is your initial balance for {account.name}? Use the balance just before the first transaction on the statement.
      </Text>
      <View style={styles.field}>
        <Text style={styles.currency}>£</Text>
        <TextInput
          accessibilityLabel={`Initial balance for ${account.name}`}
          autoFocus
          inputMode="decimal"
          onChangeText={setValue}
          placeholder="0.00"
          placeholderTextColor={colors.muted}
          style={styles.input}
          value={value}
        />
      </View>
      <PrimaryButton disabled={pence === null} label="Save balance" onPress={() => pence !== null && onSave(pence)} />
      <Pressable onPress={onDismiss} style={styles.later}>
        <Text style={styles.laterText}>Not now</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    alignItems: 'center',
    backgroundColor: 'rgba(8, 6, 14, 0.68)',
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 24,
  },
  dialog: {
    backgroundColor: '#14121F',
    borderColor: colors.hairline,
    borderRadius: 24,
    borderWidth: 1,
    maxWidth: 420,
    padding: 22,
    width: '100%',
  },
  title: { color: colors.pearl, fontFamily: fonts.display, fontSize: 22 },
  body: { color: colors.muted, fontFamily: fonts.body, fontSize: 15, lineHeight: 22, marginBottom: 14, marginTop: 4 },
  field: {
    alignItems: 'center',
    backgroundColor: colors.inset,
    borderColor: colors.hairline,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    marginBottom: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  currency: { color: colors.muted, fontFamily: fonts.semibold, fontSize: 18 },
  input: { color: colors.pearl, flex: 1, fontFamily: fonts.semibold, fontSize: 18, padding: 0 },
  later: { alignItems: 'center', marginTop: 8, paddingVertical: 10 },
  laterText: { color: colors.lavender, fontFamily: fonts.semibold, fontSize: 14 },
});
