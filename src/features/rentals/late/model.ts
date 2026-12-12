/**
 * Fiche « billet en retard » : logique PURE (aucun accès réseau, aucun calcul de prix : les montants viennent du serveur,
 * fonction `rental_late_overview`). Tout ce qui est calculé ici sert à AFFICHER : durée du retard, regroupement des appels,
 * état des quatre étapes de relance, historique, message WhatsApp.
 */
import type { HistoryAuthor } from '@/features/rentals/fiche/model';
import { authorNear } from '@/features/rentals/fiche/model';

export type LateMode = 'hourly' | 'daily' | 'extend' | 'none';

export type LateAmounts = {
  fee: number; daily: number; perHour: number; days: number; rentalTotal: number;
  paid: number; balance: number; totalDue: number; deposit: number; coverage: number | null;
};
export type BlockedReservation = { id: string; numero: string; customerId: string; customerName: string; start: string; end: string };
export type LateCustomer = {
  id: string; name: string; cinMasked: string | null; rentals: number; previousLate: number; address: string | null; blocked: boolean; blockedAt: string | null;
};
export type LateEvent = { action: string; at: string; firstName: string | null; result: string | null };
export type LateOverview = {
  rentalId: string; numero: string; displayStatus: string; dueAt: string; minutesLate: number; daysStarted: number; mode: LateMode; tolerance: number;
  feeRunning: boolean; depositInsufficient: boolean;
  /** NULL sans le droit de voir les montants : aucun chiffre n'arrive jusqu'ici. */
  amounts: LateAmounts | null;
  blocked: BlockedReservation[]; customer: LateCustomer; canBlock: boolean;
  message: { fr: string | null; ar: string | null } | null;
  events: LateEvent[];
};

const num = (v: unknown): number => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : 0);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

const MODES: LateMode[] = ['hourly', 'daily', 'extend', 'none'];

/** Réponse brute de `rental_late_overview` → objet typé. Une réponse inattendue donne des valeurs neutres, jamais d'invention. */
export function parseOverview(raw: unknown): LateOverview {
  const j = rec(raw);
  const a = j.amounts && typeof j.amounts === 'object' ? rec(j.amounts) : null;
  const c = rec(j.customer);
  const msg = j.message && typeof j.message === 'object' ? rec(j.message) : null;
  return {
    rentalId: str(j.rental_id), numero: str(j.numero), displayStatus: str(j.display_status), dueAt: str(j.due_at),
    minutesLate: num(j.minutes_late), daysStarted: num(j.days_started),
    mode: MODES.includes(j.mode as LateMode) ? (j.mode as LateMode) : 'hourly', tolerance: num(j.tolerance),
    feeRunning: j.fee_running === true, depositInsufficient: j.deposit_insufficient === true,
    amounts: a ? {
      fee: num(a.fee), daily: num(a.daily), perHour: num(a.per_hour), days: num(a.days), rentalTotal: num(a.rental_total),
      paid: num(a.paid), balance: num(a.balance), totalDue: num(a.total_due), deposit: num(a.deposit), coverage: a.coverage === null || a.coverage === undefined ? null : num(a.coverage),
    } : null,
    blocked: (Array.isArray(j.blocked) ? j.blocked : []).map((b) => {
      const r = rec(b);
      return { id: str(r.id), numero: str(r.numero), customerId: str(r.customer_id), customerName: str(r.customer_name), start: str(r.start), end: str(r.end) };
    }),
    customer: {
      id: str(c.id), name: str(c.name), cinMasked: strOrNull(c.cin_masked), rentals: num(c.rentals), previousLate: num(c.previous_late),
      address: strOrNull(c.address), blocked: c.blocked === true, blockedAt: strOrNull(c.blocked_at),
    },
    canBlock: j.can_block === true,
    message: msg ? { fr: strOrNull(msg.fr), ar: strOrNull(msg.ar) } : null,
    events: (Array.isArray(j.events) ? j.events : []).map((e) => {
      const r = rec(e);
      return { action: str(r.action), at: str(r.at), firstName: strOrNull(r.first_name), result: strOrNull(r.result) };
    }).filter((e) => e.action !== '' && !Number.isNaN(Date.parse(e.at))),
  };
}

// ---------------------------------------------------------------- durée du retard

export type LateSpan = { unit: 'day' | 'hour' | 'minute'; value: number };
/** « 58 jours » ; en dessous de 24 h « 5 h » ; en dessous d'une heure « 12 min ». Jamais « 0 ». */
export function lateSpan(minutes: number): LateSpan {
  const m = Math.max(0, Math.floor(minutes));
  if (m >= 1440) return { unit: 'day', value: Math.floor(m / 1440) };
  if (m >= 60) return { unit: 'hour', value: Math.floor(m / 60) };
  return { unit: 'minute', value: Math.max(1, m) };
}

/** Minutes de retard à l'instant `nowMs` : la valeur du serveur au moment de la lecture + le temps écoulé depuis. */
export function minutesLateNow(serverMinutes: number, fetchedAtMs: number, nowMs: number): number {
  return Math.max(0, Math.floor(serverMinutes) + Math.floor(Math.max(0, nowMs - fetchedAtMs) / 60_000));
}

// ---------------------------------------------------------------- petits formats

/** Carburant en mots : Plein, 3/4, 1/2, 1/4, Réserve (au quart le plus proche). */
export type FuelWord = 'full' | 'threeQuarters' | 'half' | 'quarter' | 'reserve';
export function fuelWord(eighths: number | null | undefined, percent?: number | null): FuelWord | null {
  const e = typeof eighths === 'number' ? eighths : typeof percent === 'number' ? percent / 12.5 : null;
  if (e === null || !Number.isFinite(e)) return null;
  const q = Math.round(Math.min(8, Math.max(0, e)) / 2);
  return (['reserve', 'quarter', 'half', 'threeQuarters', 'full'] as const)[q];
}

/** Téléphone marocain masqué au milieu : « 06 61 •• •• 42 ». Autre format : début et fin seulement. */
export function maskPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let d = phone.replace(/\D/g, '');
  if (d.startsWith('00212')) d = d.slice(5);
  else if (d.startsWith('212')) d = d.slice(3);
  if (d.length === 9) d = `0${d}`;
  if (d.length === 10) return `${d.slice(0, 2)} ${d.slice(2, 4)} •• •• ${d.slice(8)}`;
  if (d.length >= 6) return `${d.slice(0, 2)} •••• ${d.slice(-2)}`;
  return null;
}

export const firstNameOf = (full: string): string => full.trim().split(/\s+/)[0] ?? '';
export const initialsOf = (full: string): string => full.trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0)).join('').toLocaleUpperCase();

/**
 * Dates de la fiche : toujours à l'heure LOCALE du téléphone, comme tout le reste de l'application (le serveur garde des instants exacts).
 * Ainsi « Retour prévu dépassé » affiche exactement l'heure de retour prévue qu'on voit en haut du billet.
 */
export function localTime(iso: string): string {
  return new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
}
const dayKeyLocal = (iso: string | number) => { const d = new Date(iso); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
/** « 14 oct. » */
export function localDay(iso: string, language: string): string {
  return new Intl.DateTimeFormat(language === 'ar' ? 'ar-MA-u-nu-latn' : 'fr-FR', { day: 'numeric', month: 'short' }).format(new Date(iso)).replace('.', '');
}
/** « 14 oct. 18:00 » ou, si c'est aujourd'hui, « auj. 15:56 ». */
export function localShort(iso: string, nowMs: number, language: string, todayLabel: string): string {
  return dayKeyLocal(iso) === dayKeyLocal(nowMs) ? `${todayLabel} ${localTime(iso)}` : `${localDay(iso, language)} ${localTime(iso)}`;
}
/** « Karim Benali » → « Karim B. » */
export function shortName(full: string): string {
  const [first, ...rest] = full.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last.charAt(0).toLocaleUpperCase()}.` : first ?? '';
}

// ---------------------------------------------------------------- appels : regroupement

export type CallResult = 'joint' | 'no_answer' | 'voicemail' | null;
export type CallEntry = { at: string; firstName: string | null; result: CallResult };
export type CallGroup = { count: number; result: CallResult; firstAt: string; lastAt: string; firstName: string | null };

const RESULTS: Exclude<CallResult, null>[] = ['joint', 'no_answer', 'voicemail'];
const LAUNCH_WINDOW_MS = 30 * 60_000;
export const GROUP_WINDOW_MS = 10 * 60_000;

/**
 * Les appels, du plus ancien au plus récent. « Appel lancé » (touche Appeler) et « résultat de l'appel » sont deux lignes du journal :
 * un résultat prend la dernière touche « Appeler » encore libre des 30 minutes qui précèdent (même auteur si connu) ; sans résultat, l'appel reste « lancé ».
 */
export function callEntries(events: LateEvent[]): CallEntry[] {
  const asc = [...events].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const launches = asc.filter((e) => e.action === 'rental_reminder_call').map((e) => ({ e, used: false }));
  const out: CallEntry[] = [];
  for (const e of asc) {
    if (e.action !== 'rental_call_result') continue;
    const result = RESULTS.includes(e.result as never) ? (e.result as Exclude<CallResult, null>) : null;
    const end = Date.parse(e.at);
    let pick = -1;
    launches.forEach((l, i) => {
      const at = Date.parse(l.e.at);
      if (l.used || at > end || end - at > LAUNCH_WINDOW_MS) return;
      if (l.e.firstName && e.firstName && l.e.firstName !== e.firstName) return;
      if (pick < 0 || at > Date.parse(launches[pick].e.at)) pick = i;
    });
    if (pick >= 0) launches[pick].used = true;
    out.push({ at: pick >= 0 ? launches[pick].e.at : e.at, firstName: e.firstName, result });
  }
  for (const l of launches) if (!l.used) out.push({ at: l.e.at, firstName: l.e.firstName, result: null });
  return out.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/** Appels rapprochés (moins de 10 minutes d'écart) avec le même résultat : une seule ligne « ×2 ». Du plus ancien au plus récent. */
export function groupCalls(entries: CallEntry[], windowMs: number = GROUP_WINDOW_MS): CallGroup[] {
  const asc = [...entries].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const groups: CallGroup[] = [];
  for (const c of asc) {
    const last = groups[groups.length - 1];
    if (last && last.result === c.result && last.firstName === c.firstName && Date.parse(c.at) - Date.parse(last.lastAt) <= windowMs) {
      last.count += 1;
      last.lastAt = c.at;
    } else groups.push({ count: 1, result: c.result, firstAt: c.at, lastAt: c.at, firstName: c.firstName });
  }
  return groups;
}

// ---------------------------------------------------------------- les quatre étapes

export type StepState = 'done' | 'current' | 'todo';
export type Ladder = {
  calls: CallEntry[]; lastCall: CallEntry | null; messageAt: string | null; noticeAt: string | null; fileAt: string | null;
  states: [StepState, StepState, StepState, StepState];
};
/**
 * État des 4 étapes, calculé à partir de l'HISTORIQUE de la location (rien n'est stocké à part) :
 * 1 appeler (faite dès qu'un appel est noté), 2 message (envoyé), 3 mise en demeure, 4 dossier.
 * Les étapes 3 et 4 sont grisées tant que les précédentes n'ont pas été tentées (elles restent cliquables, avec une confirmation).
 */
export function ladderOf(events: LateEvent[]): Ladder {
  const calls = callEntries(events);
  const lastOf = (action: string) => events.filter((e) => e.action === action).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0]?.at ?? null;
  const messageAt = lastOf('rental_late_message');
  const noticeAt = lastOf('rental_late_notice');
  const fileAt = lastOf('rental_late_file');
  const s1: StepState = calls.length > 0 ? 'done' : 'current';
  const s2: StepState = messageAt ? 'done' : 'current';
  const s3: StepState = noticeAt ? 'done' : calls.length > 0 && messageAt ? 'current' : 'todo';
  const s4: StepState = fileAt ? 'done' : noticeAt ? 'current' : 'todo';
  return { calls, lastCall: calls[calls.length - 1] ?? null, messageAt, noticeAt, fileAt, states: [s1, s2, s3, s4] };
}

/** Confirmation à demander avant l'étape 3 ou 4 si la précédente n'a pas été tentée (clé i18n), sinon null. */
export function confirmKeyFor(step: 3 | 4, ladder: Ladder): 'noCall' | 'noMessage' | 'noNotice' | null {
  if (step === 3) return ladder.calls.length === 0 ? 'noCall' : !ladder.messageAt ? 'noMessage' : null;
  return ladder.noticeAt ? null : 'noNotice';
}

// ---------------------------------------------------------------- message de relance

/** Remplace {{nom}} dans un modèle ; les espaces en trop (variable vide) sont retirés. */
export function fillTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => vars[key] ?? '').replace(/[ \t]{2,}/g, ' ').replace(/ +([.,;!?])/g, '$1').trim();
}

/** Phrase des frais (sans montant si le droit manque ou si le retard n'est pas facturé) : clé i18n et paramètres, sinon null. */
export function feeSentence(mode: LateMode, amounts: LateAmounts | null): { key: 'perDay' | 'perHour'; params: Record<string, number> } | null {
  if (!amounts || mode === 'none') return null;
  if (mode === 'hourly') return { key: 'perHour', params: { perHour: amounts.perHour, daily: amounts.daily } };
  return { key: 'perDay', params: { daily: amounts.daily } };
}

// ---------------------------------------------------------------- paiement de la location

export type PaymentLine = { kind: 'none' | 'partial' | 'paid'; paid: number; balance: number };
export function paymentLine(a: Pick<LateAmounts, 'paid' | 'balance' | 'rentalTotal'>): PaymentLine {
  if (a.balance <= 0) return { kind: 'paid', paid: a.paid, balance: 0 };
  return { kind: a.paid > 0 ? 'partial' : 'none', paid: a.paid, balance: a.balance };
}

// ---------------------------------------------------------------- historique

export type HistoryItem = { id: string; at: string; endAt?: string; key: string; params: Record<string, string | number>; by: string | null };

/**
 * « Relances et historique » : événements de la location du plus récent au plus ancien, avec « par Prénom » quand le journal le sait.
 * Les appels rapprochés au même résultat sont regroupés (« Appels · pas de réponse ×2 · 02:01 → 02:06 »).
 */
export function lateHistory(input: {
  events: LateEvent[]; dueAt: string; departedAt: string | null; km: number | null; fuel: FuelWord | null; contractSignedAt: string | null; authors: HistoryAuthor[];
}): HistoryItem[] {
  const out: HistoryItem[] = [];
  groupCalls(callEntries(input.events)).forEach((g, i) => {
    out.push({ id: `call-${i}`, at: g.firstAt, endAt: g.count > 1 ? g.lastAt : undefined, key: g.result ? (g.count > 1 ? 'callsResult' : 'callResult') : g.count > 1 ? 'callsLaunched' : 'callLaunched', params: { count: g.count, result: g.result ?? '' }, by: g.firstName });
  });
  input.events.forEach((e, i) => {
    if (e.action === 'rental_late_message') out.push({ id: `msg-${i}`, at: e.at, key: 'messageSent', params: {}, by: e.firstName });
    else if (e.action === 'rental_late_notice') out.push({ id: `notice-${i}`, at: e.at, key: 'noticeIssued', params: {}, by: e.firstName });
    else if (e.action === 'rental_late_file') out.push({ id: `file-${i}`, at: e.at, key: 'fileIssued', params: {}, by: e.firstName });
    else if (e.action === 'customer_blocked') out.push({ id: `blk-${i}`, at: e.at, key: 'customerBlocked', params: {}, by: e.firstName });
    else if (e.action === 'customer_unblocked') out.push({ id: `unb-${i}`, at: e.at, key: 'customerUnblocked', params: {}, by: e.firstName });
  });
  if (!Number.isNaN(Date.parse(input.dueAt))) out.push({ id: 'overdue', at: input.dueAt, key: 'overdue', params: {}, by: null });
  if (input.departedAt) out.push({ id: 'departed', at: input.departedAt, key: 'departed', params: { km: input.km ?? 0, fuel: input.fuel ?? '' }, by: authorNear(input.authors, 'rental_started', input.departedAt) });
  if (input.contractSignedAt) out.push({ id: 'contract', at: input.contractSignedAt, key: 'contractSigned', params: {}, by: authorNear(input.authors, 'contract_signed', input.contractSignedAt) });
  return out.filter((h) => !Number.isNaN(Date.parse(h.at))).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
