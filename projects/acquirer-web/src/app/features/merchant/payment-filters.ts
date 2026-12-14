import { Params } from '@angular/router';
import { centsToDecimalString, tryToCents } from '@cartati/shared';
import { ListPaymentsRequestParams, TransactionStatus } from '@cartati/shared/api/acquirer';

/**
 * Filtres de la liste des transactions, tels que saisis (chaînes) et portés par l'URL (?status=...&from=...) :
 * un retour depuis le détail ou un lien partagé retrouve la même liste.
 * Dates en jours UTC (AAAA-MM-JJ), montants saisis en MAD (« 12,50 ») et envoyés en centimes.
 */
export interface PaymentFilters {
  readonly status: TransactionStatus | '';
  /** Premier jour inclus (UTC) */
  readonly from: string;
  /** Dernier jour inclus (UTC) */
  readonly to: string;
  readonly minAmount: string;
  readonly maxAmount: string;
  readonly page: number;
  readonly size: number;
}

export const PAGE_SIZES: readonly number[] = [10, 20, 50];
export const DEFAULT_PAGE_SIZE = 20;

export const EMPTY_FILTERS: PaymentFilters = { status: '', from: '', to: '', minAmount: '', maxAmount: '', page: 0, size: DEFAULT_PAGE_SIZE };

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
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

/** Erreurs de saisie des filtres, en français (vide si les filtres sont utilisables). */
export function filterErrors(filters: PaymentFilters): string[] {
  const errors: string[] = [];
  if (filters.from && !isDay(filters.from)) {
    errors.push('Date de début invalide.');
  }
  if (filters.to && !isDay(filters.to)) {
    errors.push('Date de fin invalide.');
  }
  if (isDay(filters.from) && isDay(filters.to) && filters.from > filters.to) {
    errors.push('La date de début est après la date de fin.');
  }
  const min = filters.minAmount.trim() ? tryToCents(filters.minAmount) : null;
  const max = filters.maxAmount.trim() ? tryToCents(filters.maxAmount) : null;
  if (filters.minAmount.trim() && min === null) {
    errors.push('Montant minimal invalide.');
  }
  if (filters.maxAmount.trim() && max === null) {
    errors.push('Montant maximal invalide.');
  }
  if (min !== null && max !== null && min > max) {
    errors.push('Le montant minimal dépasse le montant maximal.');
  }
  return errors;
}

/** Paramètres de GET /payments (les filtres invalides ou vides sont omis). */
export function toListParams(filters: PaymentFilters): ListPaymentsRequestParams {
  const params: { -readonly [K in keyof ListPaymentsRequestParams]: ListPaymentsRequestParams[K] } = {
    page: filters.page,
    size: filters.size,
  };
  if (filters.status) {
    params.status = filters.status;
  }
  if (isDay(filters.from)) {
    params.from = `${filters.from}T00:00:00Z`;
  }
  if (isDay(filters.to)) {
    params.to = `${nextDay(filters.to)}T00:00:00Z`;
  }
  const min = filters.minAmount.trim() ? tryToCents(filters.minAmount) : null;
  const max = filters.maxAmount.trim() ? tryToCents(filters.maxAmount) : null;
  if (min !== null) {
    params.minAmount = min;
  }
  if (max !== null) {
    params.maxAmount = max;
  }
  return params;
}

/** Filtres lus dans l'URL ; toute valeur inattendue est ignorée. Montants de l'URL en centimes. */
export function filtersFromQuery(query: Params): PaymentFilters {
  const text = (key: string) => (typeof query[key] === 'string' ? (query[key] as string) : '');
  const integer = (key: string) => {
    const value = text(key);
    return /^\d{1,12}$/.test(value) ? Number.parseInt(value, 10) : null;
  };
  const amount = (key: string) => {
    const cents = integer(key);
    return cents === null ? '' : centsToDecimalString(cents).replace('.', ',');
  };
  const size = integer('size');
  return {
    status: STATUSES.includes(text('status')) ? (text('status') as TransactionStatus) : '',
    from: isDay(text('from')) ? text('from') : '',
    to: isDay(text('to')) ? text('to') : '',
    minAmount: amount('min'),
    maxAmount: amount('max'),
    page: integer('page') ?? 0,
    size: size !== null && PAGE_SIZES.includes(size) ? size : DEFAULT_PAGE_SIZE,
  };
}

/** Paramètres d'URL des filtres (null retire le paramètre). */
export function filtersToQuery(filters: PaymentFilters): Params {
  const min = filters.minAmount.trim() ? tryToCents(filters.minAmount) : null;
  const max = filters.maxAmount.trim() ? tryToCents(filters.maxAmount) : null;
  return {
    status: filters.status || null,
    from: isDay(filters.from) ? filters.from : null,
    to: isDay(filters.to) ? filters.to : null,
    min: min ?? null,
    max: max ?? null,
    page: filters.page > 0 ? filters.page : null,
    size: filters.size !== DEFAULT_PAGE_SIZE ? filters.size : null,
  };
}
