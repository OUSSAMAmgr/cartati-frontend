import { Pipe, PipeTransform } from '@angular/core';
import { formatCents } from './money';

/** {{ payment.amount | money }} → « 1.234,56 MAD » ; {{ amount | money: 'EUR' }}. Entrée : des centimes. */
@Pipe({ name: 'money', standalone: true })
export class MoneyPipe implements PipeTransform {
  transform(cents: number | null | undefined, currency = 'MAD', locale = 'fr-MA'): string {
    return cents === null || cents === undefined ? '' : formatCents(cents, currency, locale);
  }
}
