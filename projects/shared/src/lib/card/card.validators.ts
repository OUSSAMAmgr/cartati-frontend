import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { isCvvValid, isExpiryValid, isLuhnValid, parseExpiry } from './card';

const empty = (value: unknown) => value === null || value === undefined || value === '';

/** Erreur { pan: true } si le numéro ne passe pas Luhn (champ vide : laissé à Validators.required). */
export const panValidator: ValidatorFn = (control: AbstractControl): ValidationErrors | null =>
  empty(control.value) || isLuhnValid(String(control.value)) ? null : { pan: true };

/** Erreur { expiry: 'format' | 'expired' } pour une saisie MM/AA. */
export function expiryValidator(now: () => Date = () => new Date()): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    if (empty(control.value)) {
      return null;
    }
    const expiry = parseExpiry(String(control.value));
    if (!expiry) {
      return { expiry: 'format' };
    }
    return isExpiryValid(expiry, now()) ? null : { expiry: 'expired' };
  };
}

/** Erreur { cvv: true } si ce ne sont pas 3 ou 4 chiffres. */
export const cvvValidator: ValidatorFn = (control: AbstractControl): ValidationErrors | null =>
  empty(control.value) || isCvvValid(String(control.value)) ? null : { cvv: true };
