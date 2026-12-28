/* engine/finance.ts — SOLE owner of player cash, debtFamily and ptptn
   balance changes, the ledger, income/spending/debt payment, asset
   buy/sell money movement and annual reconciliation.
   No other engine module mutates g.cash / g.debtFamily / g.ptptn;
   business, choices, salary, gig, spouse contribution, family support,
   investment, pet costs and bankruptcy restructuring all post here,
   exactly once, with category + amount + age/tick + source. */
export type LedgerEntry = {
  age: number; label: string; amount: number; balance: number;
  category?: string; source?: string; tickId?: string;
};
export type FinanceGame = {
  age: number; cash: number; debtFamily: number; ptptn: number;
  debtCard?: number; kwsp?: number; priceIndex?: unknown;
  transactions?: LedgerEntry[]; txTotal?: number;
  scheduler?: { lastProcessedTick?: string };
};
export const DEBT_FAMILY_CAP = 5000;
/* 3.4.17 Batch F: had pinjaman keluarga baharu ikut priceIndex
   (nilai asas RM5,000 pada priceIndex 1); baki sedia ada kekal
   nominal dan tidak diskala semula. */
export function debtFamilyCapFor(g: FinanceGame): number {
  const idx = Number(g?.priceIndex);
  return Number.isFinite(idx) && idx >= 0.5 && idx <= 25
    ? Math.round(DEBT_FAMILY_CAP * Math.max(0.75, Math.min(20, idx)))
    : DEBT_FAMILY_CAP;
}
const finiteNonNeg = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
};
/* Migration normalization: the only non-posting repair allowed. */
export function normalizeFinance(g: FinanceGame): void {
  g.cash = finiteNonNeg(g.cash);
  /* 3.4.24: had hanya untuk pinjaman keluarga BAHARU — baki hutang
     sedia ada (termasuk hutang lama besar) tidak sesekali dipotong
     semasa migration/load. */
  g.debtFamily = finiteNonNeg(g.debtFamily);
  g.ptptn = finiteNonNeg(g.ptptn);
  if (g.debtCard !== undefined) g.debtCard = finiteNonNeg(g.debtCard);
  if (g.kwsp !== undefined) g.kwsp = finiteNonNeg(g.kwsp);
  if (!Array.isArray(g.transactions)) g.transactions = [];
  g.txTotal = Number.isFinite(Number(g.txTotal)) ? Math.round(Number(g.txTotal)) : 0;
}
export function appendLedger(g: FinanceGame, label: string, amount: number,
  category: string, source: string): LedgerEntry | null {
  const amt = Math.round(amount);
  if (!amt) return null;
  g.txTotal = (g.txTotal || 0) + amt;
  const entry: LedgerEntry = {
    age: g.age, label, amount: amt, balance: Math.max(0, g.cash),
    category: category || (amt >= 0 ? "Pendapatan" : "Belanja"),
    source: source || "engine",
    tickId: g.scheduler?.lastProcessedTick || `age-${g.age}`,
  };
  g.transactions = g.transactions || [];
  g.transactions.push(entry);
  if (g.transactions.length > 240) g.transactions.splice(0, g.transactions.length - 240);
  return entry;
}
/* Direct cash posting (choice effects, asset buy/sell, one-off income).
   Spending beyond cash is refused here; callers that allow family debt
   use the annual accumulator / postSpendWithDebt so debt is explicit. */
export function postCash(g: FinanceGame, amount: number, label: string,
  category: string, source: string): number {
  const amt = Math.round(amount);
  if (!amt) return 0;
  if (amt < 0 && g.cash + amt < 0) return 0;
  g.cash = Math.max(0, g.cash + amt);
  appendLedger(g, label, amt, category, source);
  return amt;
}
export function postSpendWithDebt(g: FinanceGame, amount: number, label: string,
  category: string, source: string, allowDebt = true):
  { paid: number; debtAdded: number; unpaid: number } {
  const wanted = Math.max(0, Math.round(amount));
  if (!wanted) return { paid: 0, debtAdded: 0, unpaid: 0 };
  const fromCash = Math.min(Math.max(0, g.cash), wanted);
  g.cash -= fromCash;
  let rest = wanted - fromCash;
  let debtAdded = 0;
  if (rest > 0 && allowDebt) {
    debtAdded = Math.min(rest, Math.max(0, debtFamilyCapFor(g) - (g.debtFamily || 0)));
    g.debtFamily = (g.debtFamily || 0) + debtAdded;
    rest -= debtAdded;
  }
  const paid = wanted - rest;
  g.cash = Math.max(0, g.cash);
  if (paid > 0) appendLedger(g, label, -paid, category, source);
  if (debtAdded > 0) appendLedger(g, `Pinjaman keluarga (${label})`, debtAdded, "Pinjaman", source);
  return { paid, debtAdded, unpaid: rest };
}
export function addPtptnLoan(g: FinanceGame, amount: number, source: string): number {
  const amt = Math.max(0, Math.round(amount));
  if (!amt) return 0;
  g.ptptn = (g.ptptn || 0) + amt;
  g.cash += amt;
  appendLedger(g, "Pinjaman PTPTN masuk", amt, "Pinjaman", source);
  return amt;
}
export function payDebt(g: FinanceGame, amount: number, which: "family" | "ptptn" | "card",
  source: string): number {
  const balance = which === "family" ? g.debtFamily : which === "ptptn" ? g.ptptn : (g.debtCard || 0);
  const pay = Math.min(Math.max(0, Math.round(amount)), Math.max(0, g.cash), Math.max(0, balance));
  if (pay <= 0) return 0;
  g.cash -= pay;
  if (which === "family") g.debtFamily -= pay;
  else if (which === "ptptn") g.ptptn -= pay;
  else g.debtCard = (g.debtCard || 0) - pay;
  appendLedger(g, which === "ptptn" ? "Bayar PTPTN" : "Bayar hutang", -pay, "Bayar hutang", source);
  return pay;
}
/* Bankruptcy restructuring: debt halved through finance, cash untouched
   and never negative. Returns the amount written off. */
export function restructureBankruptcy(g: FinanceGame, source = "bankruptcy"): number {
  /* Penyusunan semula: hutang peribadi (keluarga + kad) separuh,
     PTPTN tidak disentuh — tiada double count. */
  const before = Math.max(0, g.debtFamily || 0) + Math.max(0, g.debtCard || 0);
  g.debtFamily = Math.round(Math.max(0, g.debtFamily || 0) / 2);
  if (g.debtCard !== undefined) g.debtCard = Math.round(Math.max(0, g.debtCard) / 2);
  g.cash = Math.max(0, g.cash);
  const writtenOff = before - g.debtFamily - Math.max(0, g.debtCard || 0);
  if (writtenOff > 0)
    appendLedger(g, "Penstrukturan hutang (muflis)", 0, "Penstrukturan", source);
  return writtenOff;
}

export type AnnualFinance = {
  income: number; incomeLabels: string[]; expenses: Record<string, number>;
  debtPaid: number; loanIn: number; assetBuy: number; assetSell: number;
  cashStart: number;
};
export function createAnnualFinance(g: FinanceGame): AnnualFinance {
  return { income: 0, incomeLabels: [], expenses: {}, debtPaid: 0,
    loanIn: 0, assetBuy: 0, assetSell: 0, cashStart: Math.max(0, g.cash) };
}
/* Annual accumulator: every yearly money movement posts through here.
   Counters feed lastFinanceSummary; ledger entries are written once at
   summary time by recordAnnualLedger (existing summary categories). */
export class AnnualFinancePoster {
  constructor(private g: FinanceGame, readonly fin: AnnualFinance) {}
  income(amount: number, label: string): number {
    const amt = Math.round(amount);
    if (amt <= 0) return 0;
    this.g.cash += amt; this.fin.income += amt;
    if (!this.fin.incomeLabels.includes(label)) this.fin.incomeLabels.push(label);
    return amt;
  }
  loan(amount: number): number {
    const amt = Math.round(amount);
    if (amt <= 0) return 0;
    this.g.cash += amt; this.fin.loanIn += amt;
    return amt;
  }
  /* PTPTN drawdown: balance and cash move together, counted as loanIn. */
  ptptnLoan(amount: number): number {
    const amt = Math.max(0, Math.round(amount));
    if (!amt) return 0;
    this.g.ptptn = (this.g.ptptn || 0) + amt;
    return this.loan(amt);
  }
  spend(parts: Record<string, number>, allowDebt = true):
    { debtAdded: number; unpaid: number; paid: number } {
    const wanted = Math.round(Object.values(parts).reduce((a, b) => a + b, 0));
    if (wanted <= 0) return { debtAdded: 0, unpaid: 0, paid: 0 };
    const fromCash = Math.min(Math.max(0, this.g.cash), wanted);
    this.g.cash -= fromCash;
    let rest = wanted - fromCash;
    let debtAdded = 0;
    if (rest > 0 && allowDebt) {
      debtAdded = Math.min(rest, Math.max(0, debtFamilyCapFor(this.g) - (this.g.debtFamily || 0)));
      this.g.debtFamily = (this.g.debtFamily || 0) + debtAdded;
      this.fin.loanIn += debtAdded;
      rest -= debtAdded;
    }
    const paid = wanted - rest;
    if (paid > 0) {
      let allocated = 0;
      const keys = Object.keys(parts).filter(k => parts[k] > 0);
      keys.forEach((k, i) => {
        const v = i === keys.length - 1 ? paid - allocated
          : Math.round(parts[k] / wanted * paid);
        allocated += v;
        if (v > 0) this.fin.expenses[k] = (this.fin.expenses[k] || 0) + v;
      });
    }
    this.g.cash = Math.max(0, this.g.cash);
    return { debtAdded, unpaid: rest, paid };
  }
  debtPaid(amount: number): number {
    const amt = Math.min(Math.round(amount), Math.max(0, this.g.cash));
    if (amt <= 0) return 0;
    this.g.cash -= amt; this.fin.debtPaid += amt;
    return amt;
  }
  assetBuy(amount: number): number {
    const amt = Math.min(Math.max(0, Math.round(amount)), Math.max(0, this.g.cash));
    if (amt <= 0) return 0;
    this.g.cash -= amt; this.fin.assetBuy += amt;
    return amt;
  }
  assetSell(amount: number): number {
    const amt = Math.max(0, Math.round(amount));
    if (!amt) return 0;
    this.g.cash += amt; this.fin.assetSell += amt;
    return amt;
  }
}
export type FinanceSummaryLike = {
  income: number; loanIn: number; totalExpenses: number; debtPaid: number;
  assetBuy: number; assetSell: number; cashStart: number; cashEnd: number;
};
/* cashEnd = cashStart + income + loanIn + assetSell
             - expenses - debtPaid - assetBuy */
export function reconcileSummary(f: FinanceSummaryLike): boolean {
  const expected = f.cashStart + f.income + f.loanIn + f.assetSell
    - f.totalExpenses - f.debtPaid - f.assetBuy;
  return Math.abs(expected - f.cashEnd) <= 1 && f.cashEnd >= 0;
}
export function recordAnnualLedger(g: FinanceGame, fin: AnnualFinance,
  totalExpenses: number): void {
  void totalExpenses;
  if (fin.income > 0)
    appendLedger(g, `Pendapatan umur ${g.age} (${fin.incomeLabels.join(" + ")})`,
      fin.income, "Pendapatan", "annual-finance");
  for (const [cat, amt] of Object.entries(fin.expenses))
    if (amt > 0) appendLedger(g, `Belanja ${cat.toLowerCase()} umur ${g.age}`, -amt, cat, "annual-finance");
  if (fin.debtPaid > 0)
    appendLedger(g, `Bayar hutang umur ${g.age}`, -fin.debtPaid, "Bayar hutang", "annual-finance");
  if (fin.loanIn > 0)
    appendLedger(g, `Pinjaman masuk umur ${g.age}`, fin.loanIn, "Pinjaman", "annual-finance");
  if (fin.assetBuy > 0)
    appendLedger(g, `Beli aset umur ${g.age}`, -fin.assetBuy, "Aset", "annual-finance");
  if (fin.assetSell > 0)
    appendLedger(g, `Jual aset umur ${g.age}`, fin.assetSell, "Aset", "annual-finance");
}
