import { RefusalCode, TransactionStatus } from '@cartati/shared/api/acquirer';
import { ApiError } from './api-error';
import { ERROR_MESSAGES, REFUSAL_MESSAGES, TRANSACTION_STATUS_LABELS, messageForCode } from './error-messages';

describe('error messages', () => {
  it('translates_every_refusal_code_of_the_contract', () => {
    for (const code of Object.values(RefusalCode)) {
      expect(REFUSAL_MESSAGES[code]).toBeTruthy();
      expect(messageForCode(code)).toBe(REFUSAL_MESSAGES[code]);
    }
  });

  it('labels_every_transaction_status_of_the_contract', () => {
    for (const status of Object.values(TransactionStatus)) {
      expect(TRANSACTION_STATUS_LABELS[status]).toBeTruthy();
    }
  });

  it('falls_back_to_a_generic_message_for_unknown_codes', () => {
    expect(messageForCode('CODE_FUTUR')).toBe(ERROR_MESSAGES['ERREUR_INCONNUE']);
    expect(messageForCode(null)).toBe(ERROR_MESSAGES['ERREUR_INCONNUE']);
  });

  it('never_falls_back_on_the_prototype', () => {
    expect(messageForCode('toString')).toBe(ERROR_MESSAGES['ERREUR_INCONNUE']);
  });

  it('api_error_exposes_the_french_message_and_problem_fields', () => {
    const error = new ApiError(400, 'VALIDATION_ERROR', {
      code: 'VALIDATION_ERROR',
      transactionId: 'f0e1d2c3-b4a5-4678-9abc-def012345678',
      errors: { amount: 'doit être positif' },
    });
    expect(error.message).toBe('Certaines informations sont invalides.');
    expect(error.fieldErrors).toEqual({ amount: 'doit être positif' });
    expect(error.transactionId).toBe('f0e1d2c3-b4a5-4678-9abc-def012345678');
    expect(error.outcomeUnknown).toBe(false);
    expect(new ApiError(0, 'DELAI_DEPASSE').outcomeUnknown).toBe(true);
  });
});
