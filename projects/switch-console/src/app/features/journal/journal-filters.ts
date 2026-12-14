import { Params } from '@angular/router';
import { PENDING_REASON_LABELS, REFUSAL_MESSAGES, TRANSACTION_STATUS_LABELS, UUID_PATTERN } from '@cartati/shared';
import { ListTransactionsRequestParams, TransactionStatus, TransactionView } from '@cartati/shared/api/switch';

/**
 * Filtres du journal du switch, portés par l'URL (?tx=...&status=...) : un lien partagé pendant la démo
 * retrouve la même recherche. Dates en jours UTC (AAAA-MM-JJ), fin incluse à l'écran, exclue dans le contrat.
 */
export interface JournalFilters {
  readonly transactionId: string;
  readonly status: TransactionStatus | '';
  readonly issuerId: string;
  readonly merchantId: string;
  /** Premier jour inclus (UTC) */
  readonly from: string;
  /** Dernier jour inclus (UTC) */
  readonly to: string;
  readonly page: number;
  readonly size: number;
}

export const PAGE_SIZES: readonly number[] = [10, 20, 50, 100];
export const DEFAULT_PAGE_SIZE = 20;

export const EMPTY_FILTERS: JournalFilters = {
  transactionId: '',
  status: '',
  issuerId: '',
  merchantId: '',
  from: '',
  to: '',
  page: 0,
  size: DEFAULT_PAGE_SIZE,
};

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const IDENTIFIER_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const STATUSES = Object.values(TransactionStatus) as string[];

function isDay(value: string): boolean {
  return DAY_PATTERN.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

/** Lendemain d'un jour UTC (borne de fin exclue du contrat). */
export function nextDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

/** Erreurs de saisie, en français (vide si les filtres sont utilisables). */
export function filterErrors(filters: JournalFilters): string[] {
  const errors: string[] = [];
  const tx = filters.transactionId.trim();
  if (tx && !isUuid(tx)) {
    errors.push('Identifiant de transaction invalide (UUID attendu).');
  }
  if (filters.issuerId.trim() && !IDENTIFIER_PATTERN.test(filters.issuerId.trim())) {
    errors.push('Émetteur invalide.');
  }
  if (filters.merchantId.trim() && !IDENTIFIER_PATTERN.test(filters.merchantId.trim())) {
    errors.push('Commerçant invalide.');
  }
  if (filters.from && !isDay(filters.from)) {
    errors.push('Date de début invalide.');
  }
  if (filters.to && !isDay(filters.to)) {
    errors.push('Date de fin invalide.');
  }
  if (isDay(filters.from) && isDay(filters.to) && filters.from > filters.to) {
    errors.push('La date de début est après la date de fin.');
  }
  return errors;
}

/** Paramètres de GET /api/switch/transactions (les filtres vides ou invalides sont omis). */
export function toListParams(filters: JournalFilters): ListTransactionsRequestParams {
  const params: { -readonly [K in keyof ListTransactionsRequestParams]: ListTransactionsRequestParams[K] } = {
    page: filters.page,
    size: filters.size,
  };
  const tx = filters.transactionId.trim().toLowerCase();
  if (isUuid(tx)) {
    params.transactionId = tx;
  }
  if (filters.status) {
    params.status = filters.status;
  }
  if (IDENTIFIER_PATTERN.test(filters.issuerId.trim())) {
    params.issuerId = filters.issuerId.trim();
  }
  if (IDENTIFIER_PATTERN.test(filters.merchantId.trim())) {
    params.merchantId = filters.merchantId.trim();
  }
  if (isDay(filters.from)) {
    params.from = `${filters.from}T00:00:00Z`;
  }
  if (isDay(filters.to)) {
    params.to = `${nextDay(filters.to)}T00:00:00Z`;
  }
  return params;
}

/** Filtres lus dans l'URL ; toute valeur inattendue est ignorée. */
export function filtersFromQuery(query: Params): JournalFilters {
  const text = (key: string) => (typeof query[key] === 'string' ? (query[key] as string).trim() : '');
  const integer = (key: string) => (/^\d{1,6}$/.test(text(key)) ? Number.parseInt(text(key), 10) : null);
  const size = integer('size');
  return {
    transactionId: isUuid(text('tx')) ? text('tx').toLowerCase() : '',
    status: STATUSES.includes(text('status')) ? (text('status') as TransactionStatus) : '',
    issuerId: IDENTIFIER_PATTERN.test(text('issuer')) ? text('issuer') : '',
    merchantId: IDENTIFIER_PATTERN.test(text('merchant')) ? text('merchant') : '',
    from: isDay(text('from')) ? text('from') : '',
    to: isDay(text('to')) ? text('to') : '',
    page: integer('page') ?? 0,
    size: size !== null && PAGE_SIZES.includes(size) ? size : DEFAULT_PAGE_SIZE,
  };
}

/** Paramètres d'URL des filtres (null retire le paramètre). */
export function filtersToQuery(filters: JournalFilters): Params {
  const tx = filters.transactionId.trim().toLowerCase();
  return {
    tx: isUuid(tx) ? tx : null,
    status: filters.status || null,
    issuer: filters.issuerId.trim() || null,
    merchant: filters.merchantId.trim() || null,
    from: isDay(filters.from) ? filters.from : null,
    to: isDay(filters.to) ? filters.to : null,
    page: filters.page > 0 ? filters.page : null,
    size: filters.size !== DEFAULT_PAGE_SIZE ? filters.size : null,
  };
}

/**
 * Résumé du résultat de l'émetteur pour une ligne du journal : code de refus, motif d'attente, ou rien.
 * Le reversal en cours ou acquitté est signalé à part (colonne dédiée).
 */
export function reversalLabel(transaction: TransactionView): string {
  switch (transaction.reversalStatus) {
    case 'PENDING':
      return 'Reversal en cours';
    case 'ACKNOWLEDGED':
      return 'Reversal acquitté';
    default:
      return '';
  }
}

/** Latence de l'émetteur affichée en ms (absente si l'émetteur n'a pas répondu). */
export function latencyLabel(transaction: TransactionView): string {
  return typeof transaction.issuerLatencyMs === 'number' ? `${transaction.issuerLatencyMs} ms` : '—';
}

const isUuid = (value: string) => UUID_PATTERN.test(value);

/**
 * Libellés partagés (tables typées sur les énumérations de l'acquéreur) : les valeurs des contrats sont les
 * mêmes chez le switch, la recherche se fait donc par la chaîne.
 */
const lookup = (table: Readonly<Record<string, string>>, key: string | undefined): string => (key ? (table[key] ?? key) : '');

export function statusLabel(status: string): string {
  return lookup(TRANSACTION_STATUS_LABELS, status);
}

/** Détail de la décision : code de refus (avec son libellé) ou motif d'attente. */
export function outcomeLabel(transaction: TransactionView): string {
  if (transaction.refusalCode) {
    return `${transaction.refusalCode} · ${lookup(REFUSAL_MESSAGES, transaction.refusalCode)}`;
  }
  if (transaction.pendingReason) {
    return `${transaction.pendingReason} · ${lookup(PENDING_REASON_LABELS, transaction.pendingReason)}`;
  }
  return transaction.authorizationCode ? `Code ${transaction.authorizationCode}` : '';
}
