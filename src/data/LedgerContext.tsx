import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { todayISO } from '../domain/dates';
import { prepareLedger } from '../domain/engine/prepare';
import { buildSnapshot, listMonths, type MonthSnapshot } from '../domain/engine/snapshot';
import { formatGBP } from '../domain/money';
import { emptyLedger, type AgreementType, type Ledger } from '../domain/types';
import { manualAgreement, type IngestDraft } from '../ingest/ingest';
import { buildOnTrackLedger, buildTightLedger } from './sample';
import { deleteStoredLedger, loadLedger, saveLedger } from './storage';

type LedgerApi = {
  ready: boolean;
  ledger: Ledger;
  asOfISO: string;
  month: string | null;
  months: string[];
  snapshot: MonthSnapshot | null;
  setMonth: (month: string) => void;
  loadPreset: (preset: 'on-track' | 'tight') => void;
  removeDocument: (id: string) => void;
  addDraft: (draft: IngestDraft) => void;
  completeManual: (input: ManualInput) => void;
  setTweakActive: (id: string, active: boolean) => void;
  setDisplayName: (name: string) => void;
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
      loadPreset: (preset) => {
        const next = preset === 'on-track' ? buildOnTrackLedger(asOfISO) : buildTightLedger(asOfISO);
        setMonth(listMonths(next)[0] ?? '2026-12');
        touch(() => next);
      },
      removeDocument: (id) => {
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
            {
              ...current,
              documents: [...current.documents, draft.document],
              transactions: [...current.transactions, ...draft.transactions],
              agreements: [...current.agreements, ...draft.agreements],
            },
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
                  ? { ...document, status: 'ready', parserSource: 'manual', summaryLabel: summary, recordCount: transaction ? 1 : document.recordCount }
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
      setDisplayName: (name) => {
        touch((current) => ({ ...current, profile: { ...current.profile, displayName: name } }));
      },
      deleteAll: async () => {
        persist.current = false;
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
