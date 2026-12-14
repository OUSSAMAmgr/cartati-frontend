import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ApiError } from '@cartati/shared';
import { Payment } from '@cartati/shared/api/acquirer';
import { of, throwError } from 'rxjs';
import { OtpDialogComponent, OtpDialogData } from './otp-dialog.component';

const pending = (attempts: number) =>
  ({ transactionId: 't', status: 'EN_ATTENTE', pendingReason: 'OTP_REQUIRED', otpAttemptsLeft: attempts, maskedPan: '453210******1234' }) as Payment;

describe('OtpDialogComponent', () => {
  let submit: jest.Mock;
  let close: jest.Mock;

  function render() {
    TestBed.configureTestingModule({
      imports: [OtpDialogComponent],
      providers: [
        provideNoopAnimations(),
        { provide: MAT_DIALOG_DATA, useValue: { payment: pending(3), submit } satisfies OtpDialogData },
        { provide: MatDialogRef, useValue: { close } },
      ],
    });
    const fixture = TestBed.createComponent(OtpDialogComponent);
    fixture.detectChanges();
    return fixture;
  }

  function type(fixture: ReturnType<typeof render>, code: string) {
    const element: HTMLElement = fixture.nativeElement;
    const input = element.querySelector<HTMLInputElement>('[data-testid="otp-input"]') as HTMLInputElement;
    input.value = code;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const form = element.querySelector('form') as HTMLFormElement;
    const event = new Event('submit', { cancelable: true });
    form.dispatchEvent(event);
    fixture.detectChanges();
    return event;
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
    submit = jest.fn();
    close = jest.fn();
  });

  it('submits_through_angular_without_native_form_submission', () => {
    submit.mockReturnValue(of({ ...pending(0), status: 'AUTORISEE', pendingReason: undefined }));
    const fixture = render();
    const event = type(fixture, '123456');
    expect(event.defaultPrevented).toBe(true);
    expect(submit).toHaveBeenCalledWith('123456');
    expect(close).toHaveBeenCalledWith({ kind: 'payment', payment: expect.objectContaining({ status: 'AUTORISEE' }) });
  });

  it('wrong_code_keeps_the_dialog_open_with_the_remaining_attempts', () => {
    submit.mockReturnValue(of(pending(2)));
    const fixture = render();
    type(fixture, '000000');
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(close).not.toHaveBeenCalled();
    expect(text).toContain('Essais restants : 2');
    expect(text).toContain('Code incorrect');
  });

  it('does_not_send_an_incomplete_code', () => {
    const fixture = render();
    type(fixture, '12a');
    expect(submit).not.toHaveBeenCalled();
  });

  it('unknown_outcome_closes_to_the_pending_screen', () => {
    submit.mockReturnValue(throwError(() => new ApiError(0, 'DELAI_DEPASSE')));
    type(render(), '123456');
    expect(close).toHaveBeenCalledWith({ kind: 'unknown' });
  });

  it('business_error_stays_in_the_dialog', () => {
    submit.mockReturnValue(throwError(() => new ApiError(409, 'OTP_NON_ATTENDU')));
    const fixture = render();
    type(fixture, '123456');
    expect(close).not.toHaveBeenCalled();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain("Aucun code de confirmation n'est attendu");
  });
});
