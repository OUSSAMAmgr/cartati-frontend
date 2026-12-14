import { fakeAsync, tick } from '@angular/core/testing';
import { ApiError } from '@cartati/shared';
import { Payment } from '@cartati/shared/api/acquirer';
import { Observable, of, throwError } from 'rxjs';
import { isApproved, isSettled, pollUntil } from './payment-polling';

const payment = (status: Payment['status'], pendingReason?: Payment['pendingReason']) =>
  ({ status, pendingReason }) as Payment;

describe('isSettled', () => {
  it('waits_while_the_issuer_has_not_answered', () => {
    expect(isSettled(payment('EN_ATTENTE', 'ISSUER_TIMEOUT'))).toBe(false);
    expect(isSettled(payment('EN_ATTENTE'))).toBe(false);
  });

  it('stops_on_final_status_or_on_otp', () => {
    expect(isSettled(payment('AUTORISEE'))).toBe(true);
    expect(isSettled(payment('REFUSEE'))).toBe(true);
    expect(isSettled(payment('ANNULEE'))).toBe(true);
    expect(isSettled(payment('EN_ATTENTE', 'OTP_REQUIRED'))).toBe(true);
  });

  it('approves_only_authorized_or_captured', () => {
    expect(isApproved(payment('AUTORISEE'))).toBe(true);
    expect(isApproved(payment('CAPTUREE'))).toBe(true);
    expect(isApproved(payment('EN_ATTENTE'))).toBe(false);
    expect(isApproved(payment('ANNULEE'))).toBe(false);
  });
});

describe('pollUntil', () => {
  it('polls_on_schedule_and_stops_when_done', fakeAsync(() => {
    const answers = ['a', 'b', 'c', 'd'];
    let calls = 0;
    const seen: string[] = [];
    let completed = false;
    pollUntil(() => of(answers[calls++]), (value) => value === 'c', [100, 200, 300, 400]).subscribe({
      next: (value) => seen.push(value),
      complete: () => (completed = true),
    });
    tick(99);
    expect(calls).toBe(0);
    tick(1);
    expect(seen).toEqual(['a']);
    tick(200);
    expect(seen).toEqual(['a', 'b']);
    tick(300);
    expect(seen).toEqual(['a', 'b', 'c']);
    expect(completed).toBe(true);
    tick(1000);
    expect(calls).toBe(3);
  }));

  it('completes_without_value_when_the_schedule_is_exhausted', fakeAsync(() => {
    let completed = false;
    let calls = 0;
    pollUntil(() => { calls++; return of('x'); }, () => false, [10, 10]).subscribe({ complete: () => (completed = true) });
    tick(20);
    expect(calls).toBe(2);
    expect(completed).toBe(true);
  }));

  it('ignores_transient_errors_and_retries', fakeAsync(() => {
    const responses: Observable<string>[] = [
      throwError(() => new ApiError(0, 'DELAI_DEPASSE')),
      throwError(() => new ApiError(503, 'SERVICE_INDISPONIBLE')),
      of('ok'),
    ];
    let index = 0;
    const seen: string[] = [];
    pollUntil(() => responses[index++], () => true, [10, 10, 10]).subscribe((value) => seen.push(value));
    tick(30);
    expect(seen).toEqual(['ok']);
  }));

  it('stops_on_a_definitive_error', fakeAsync(() => {
    let error: unknown;
    let calls = 0;
    pollUntil(() => { calls++; return throwError(() => new ApiError(410, 'SESSION_EXPIREE')); }, () => true, [10, 10]).subscribe({
      error: (e: unknown) => (error = e),
    });
    tick(20);
    expect(calls).toBe(1);
    expect((error as ApiError).code).toBe('SESSION_EXPIREE');
  }));
});
