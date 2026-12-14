import { ChangeDetectionStrategy, Component, OnInit, effect, inject, untracked } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  MaskPanPipe,
  MoneyPipe,
  PENDING_REASON_LABELS,
  REFUSAL_MESSAGES,
  cvvValidator,
  expiryValidator,
  normalizePan,
  panValidator,
  parseExpiry,
} from '@cartati/shared';
import { CardData, Payment } from '@cartati/shared/api/acquirer';
import { CheckoutFlow, OtpOutcome } from './checkout-flow';
import { OtpDialogComponent, OtpDialogData } from './otp-dialog.component';
import { isApproved } from './payment-polling';

@Component({
  selector: 'ct-checkout-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    NgTemplateOutlet,
    MatCardModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
    MatProgressSpinnerModule,
    MoneyPipe,
    MaskPanPipe,
  ],
  providers: [CheckoutFlow],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './checkout-page.component.html',
  styleUrl: './checkout-page.component.scss',
})
export class CheckoutPageComponent implements OnInit {
  protected readonly flow = inject(CheckoutFlow);
  private readonly dialog = inject(MatDialog);
  private otpDialog?: MatDialogRef<OtpDialogComponent, OtpOutcome>;

  protected readonly form = new FormGroup({
    pan: new FormControl('', { nonNullable: true, validators: [Validators.required, panValidator] }),
    expiry: new FormControl('', { nonNullable: true, validators: [Validators.required, expiryValidator()] }),
    cvv: new FormControl('', { nonNullable: true, validators: [Validators.required, cvvValidator] }),
  });

  constructor() {
    // La modale OTP suit l'état : ouverte quand un code est attendu, sauf si le client l'a fermée
    effect(() => {
      const view = this.flow.view();
      untracked(() => {
        if (view.kind === 'otp' && !view.dismissed) {
          this.openOtp(view.payment);
        } else if (view.kind !== 'otp') {
          this.otpDialog?.close();
        }
      });
    });
  }

  ngOnInit(): void {
    this.flow.start();
  }

  protected pay(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { pan, expiry, cvv } = this.form.getRawValue();
    const parsed = parseExpiry(expiry);
    if (!parsed) {
      return;
    }
    // Construit à l'envoi, jamais conservé ailleurs que dans le formulaire
    const card: CardData = { pan: normalizePan(pan), expiryMonth: parsed.month, expiryYear: parsed.year, cvv };
    this.flow.submit(card);
  }

  protected newPayment(): void {
    this.form.reset();
    this.flow.restart();
  }

  protected approved(payment: Payment): boolean {
    return isApproved(payment);
  }

  protected refusalMessage(payment: Payment): string {
    return payment.refusalCode ? REFUSAL_MESSAGES[payment.refusalCode] : 'Paiement refusé.';
  }

  protected pendingMessage(payment: Payment | null): string {
    return payment?.pendingReason ? PENDING_REASON_LABELS[payment.pendingReason] : 'Nous attendons la réponse de votre banque.';
  }

  private openOtp(payment: Payment): void {
    if (this.otpDialog) {
      return;
    }
    const data: OtpDialogData = { payment, submit: (otp) => this.flow.submitOtp(otp) };
    this.otpDialog = this.dialog.open<OtpDialogComponent, OtpDialogData, OtpOutcome>(OtpDialogComponent, {
      data,
      disableClose: true,
      width: '420px',
      maxWidth: '95vw',
      autoFocus: 'first-tabbable',
    });
    this.otpDialog.afterClosed().subscribe((outcome) => {
      this.otpDialog = undefined;
      this.flow.otpClosed(outcome ?? { kind: 'dismissed' });
    });
  }
}
