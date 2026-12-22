import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { todayISO } from '../domain/dates';
import { linkSource, pinStartingBalance } from '../domain/engine/accounts';
import { prepareLedger } from '../domain/engine/prepare';
import { buildSnapshot, listMonths, type MonthSnapshot } from '../domain/engine/snapshot';
import { formatGBP } from '../domain/money';
import {
  defaultSettings,
  emptyLedger,
  type AccountGroup,
  type AgreementType,
  type Ledger,
  type Settings,
} from '../domain/types';
import { manualAgreement, rescanDocument, type IngestDraft } from '../ingest/ingest';
import { deleteDocumentFile } from './documentStore';
import { loadSamplePreset, type SamplePreset } from './sample';
import { deleteStoredLedger, loadLedger, saveLedger } from './storage';

export type { SamplePreset };

type LedgerApi = {
  ready: boolean;
  ledger: Ledger;
  asOfISO: string;
  month: string | null;
  months: string[];
  snapshot: MonthSnapshot | null;
  setMonth: (month: string) => void;
  loadPreset: (preset: SamplePreset) => Promise<void>;
  removeDocument: (id: string) => void;
  addDraft: (draft: IngestDraft) => void;
  replaceDocument: (id: string, draft: IngestDraft) => void;
  markDocumentRead: (id: string) => void;
  rescan: (id: string) => Promise<void>;
  completeManual: (input: ManualInput) => void;
  setTweakActive: (id: string, active: boolean) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  setAccountGroups: (groups: AccountGroup[]) => void;
  setDisplayName: (name: string) => void;
  /** Absolute balance (pence) the day before an account's first transaction, for accounts flagged `needsStartingBalance`. */
  setStartingBalance: (accountId: string, balancePence: number) => void;
  deleteAll: () => Promise<void>;
};

type ManualInput = {
  documentId: string;
  provider: string;
  type: AgreementType;
  monthlyPayment: number;
  balance: number;
  dueDate: string;
  apr: number | null;
};

const LedgerContext = createContext<LedgerApi | null>(null);

export function LedgerProvider({ children }: { children: ReactNode }) {
  const asOfISO = useMemo(() => todayISO(), []);
  const [ledger, setLedger] = useState<Ledger>(emptyLedger);
  const [ready, setReady] = useState(false);
  const [month, setMonth] = useState<string | null>(null);
  const persist = useRef(true);

  useEffect(() => {
    let live = true;
    loadLedger()
      .then((stored) => {
        if (!live) return;
        if (stored) {
          const prepared = prepareLedger(stored, asOfISO);
          setLedger(prepared);
          setMonth(listMonths(prepared)[0] ?? null);
        }
        setReady(true);
      })
      .catch(() => {
        if (live) setReady(true);
      });
    return () => {
      live = false;
    };
  }, [asOfISO]);

  useEffect(() => {
    if (!ready || !persist.current) return;
    saveLedger(ledger).catch(() => undefined);
  }, [ledger, ready]);

  const months = useMemo(() => listMonths(ledger), [ledger]);
  const selected = month && months.includes(month) ? month : (months[0] ?? null);
  const snapshot = selected ? buildSnapshot(ledger, selected, asOfISO) : null;

  const touch = useCallback((update: (current: Ledger) => Ledger) => {
    persist.current = true;
    setLedger((current) => update(current));
  }, []);

  const value = useMemo<LedgerApi>(
    () => ({
      ready,
      ledger,
      asOfISO,
      month: selected,
      months,
      snapshot,
      setMonth,
      loadPreset: async (preset) => {
        const next = await loadSamplePreset(preset, asOfISO);
        setMonth(listMonths(next)[0] ?? '2026-12');
        touch(() => next);
      },
      removeDocument: (id) => {
        const target = ledger.documents.find((document) => document.id === id);
        void deleteDocumentFile(target?.localUri);
        touch((current) =>
          prepareLedger(
            {
              ...current,
              documents: current.documents.filter((document) => document.id !== id),
              transactions: current.transactions.filter((transaction) => transaction.documentId !== id),
              agreements: current.agreements.filter((agreement) => agreement.documentId !== id),
            },
            asOfISO,
          ),
        );
      },
      addDraft: (draft) => {
        touch((current) =>
          prepareLedger(
            linkSource(
              {
                ...current,
                documents: [...current.documents, draft.document],
                transactions: [...current.transactions, ...draft.transactions],
                agreements: [...current.agreements, ...draft.agreements],
              },
              { sourceId: draft.document.id, account: draft.account, anchors: draft.balanceAnchors },
            ),
            asOfISO,
          ),
        );
      },
      replaceDocument: (id, draft) => {
        touch((current) =>
          prepareLedger(
            linkSource(
              {
                ...current,
                documents: current.documents.map((document) =>
                  document.id === id
                    ? { ...draft.document, id, localUri: document.localUri ?? draft.document.localUri, readAt: document.readAt }
                    : document,
                ),
                transactions: [
                  ...current.transactions.filter((transaction) => transaction.documentId !== id),
                  ...draft.transactions.map((transaction) => ({ ...transaction, documentId: id })),
                ],
                agreements: [
                  ...current.agreements.filter((agreement) => agreement.documentId !== id),
                  ...draft.agreements.map((agreement) => ({ ...agreement, documentId: id })),
                ],
              },
              { sourceId: id, account: draft.account, anchors: draft.balanceAnchors },
            ),
            asOfISO,
          ),
        );
      },
      markDocumentRead: (id) => {
        touch((current) => ({
          ...current,
          documents: current.documents.map((document) =>
            document.id === id ? { ...document, readAt: document.readAt ?? new Date().toISOString() } : document,
          ),
        }));
      },
      rescan: async (id) => {
        const document = ledger.documents.find((item) => item.id === id);
        if (!document) return;
        const draft = await rescanDocument(document, asOfISO);
        if (!draft) return;
        touch((current) =>
          prepareLedger(
            linkSource(
              {
                ...current,
                documents: current.documents.map((item) =>
                  item.id === id
                    ? { ...draft.document, id, localUri: item.localUri ?? draft.document.localUri, readAt: item.readAt }
                    : item,
                ),
                transactions: [
                  ...current.transactions.filter((transaction) => transaction.documentId !== id),
                  ...draft.transactions.map((transaction) => ({ ...transaction, documentId: id })),
                ],
                agreements: [
                  ...current.agreements.filter((agreement) => agreement.documentId !== id),
                  ...draft.agreements.map((agreement) => ({ ...agreement, documentId: id })),
                ],
              },
              { sourceId: id, account: draft.account, anchors: draft.balanceAnchors },
            ),
            asOfISO,
          ),
        );
      },
      completeManual: (input) => {
        const { agreement, transaction } = manualAgreement(input);
        const summary =
          agreement.balance > 0
            ? `Ready · ${formatGBP(agreement.balance)} balance`
            : `Ready · ${formatGBP(agreement.monthlyPayment)} a month`;
        touch((current) =>
          prepareLedger(
            {
              ...current,
              documents: current.documents.map((document) =>
                document.id === input.documentId
                  ? {
                      ...document,
                      status: 'ready',
                      parserSource: 'manual',
                      summaryLabel: summary,
                      recordCount: transaction ? 1 : document.recordCount,
                      documentType:
                        input.type === 'mortgage'
                          ? 'mortgage'
                          : input.type === 'car_finance'
                            ? 'car_finance'
                            : input.type === 'credit_card'
                              ? 'credit_card'
                              : document.documentType,
                    }
                  : document,
              ),
              agreements: [...current.agreements, agreement],
              transactions: transaction ? [...current.transactions, transaction] : current.transactions,
            },
            asOfISO,
          ),
        );
      },
      setTweakActive: (id, active) => {
        touch((current) => ({
          ...current,
          tweaks: current.tweaks.map((tweak) => (tweak.id === id ? { ...tweak, isActive: active } : tweak)),
        }));
      },
      updateSettings: (patch) => {
        touch((current) => ({
          ...current,
          settings: { ...defaultSettings(), ...current.settings, ...patch },
        }));
      },
      setAccountGroups: (groups) => {
        touch((current) => ({ ...current, accountGroups: groups }));
      },
      setDisplayName: (name) => {
        touch((current) => ({ ...current, profile: { ...current.profile, displayName: name } }));
      },
      setStartingBalance: (accountId, balancePence) => {
        touch((current) => prepareLedger(pinStartingBalance(current, accountId, balancePence), asOfISO));
      },
      deleteAll: async () => {
        persist.current = false;
        await Promise.all(ledger.documents.map((document) => deleteDocumentFile(document.localUri)));
        setLedger(emptyLedger());
        setMonth(null);
        await deleteStoredLedger();
      },
    }),
    [asOfISO, ledger, months, ready, selected, snapshot, touch],
  );

  return <LedgerContext.Provider value={value}>{children}</LedgerContext.Provider>;
}

export function useLedger(): LedgerApi {
  const value = useContext(LedgerContext);
  if (!value) throw new Error('useLedger must be used inside LedgerProvider');
  return value;
}
