import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { DatePipe } from '@angular/common';
import { toApiError } from '@cartati/shared';
import { Payment } from '@cartati/shared/api/acquirer';
import { Observable } from 'rxjs';
import { OtpOutcome } from './checkout-flow';

export interface OtpDialogData {
  readonly payment: Payment;
  readonly submit: (otp: string) => Observable<Payment>;
}

/**
 * 3D Secure simplifié : saisie du code à 6 chiffres envoyé par SMS au porteur. Un mauvais code renvoie le
 * paiement toujours EN_ATTENTE avec moins d'essais : la modale reste ouverte et affiche le compteur.
 * Le code n'est jamais gardé après l'envoi ni journalisé.
 */
@Component({
  selector: 'ct-otp-dialog',
  standalone: true,
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatProgressBarModule, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>Confirmez votre paiement</h2>
    <form [formGroup]="form" (ngSubmit)="send()">
      <mat-dialog-content>
        <p>
          Votre banque a envoyé un code à 6 chiffres par SMS au titulaire de la carte
          <strong>{{ payment().maskedPan }}</strong>.
        </p>
        <mat-form-field appearance="outline" class="code">
          <mat-label>Code de confirmation</mat-label>
          <input
            matInput
            formControlName="otp"
            inputmode="numeric"
            autocomplete="one-time-code"
            maxlength="6"
            data-testid="otp-input"
          />
          @if (otp.hasError('pattern')) {
            <mat-error>6 chiffres</mat-error>
          }
        </mat-form-field>
        <p class="hint" data-testid="otp-attempts">
          @if (payment().otpAttemptsLeft !== undefined) {
            Essais restants : {{ payment().otpAttemptsLeft }}
          }
          @if (payment().otpExpiresAt) {
            · valable jusqu'à {{ payment().otpExpiresAt | date: 'HH:mm' }}
          }
        </p>
        @if (error()) {
          <p class="error" role="alert" data-testid="otp-error">{{ error() }}</p>
        }
        @if (sending()) {
          <mat-progress-bar mode="indeterminate" />
        }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" [disabled]="sending()" (click)="cancel()">Annuler</button>
        <button mat-flat-button type="submit" [disabled]="sending() || otp.invalid" data-testid="otp-submit">Valider</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .code {
      width: 100%;
    }
    .code input {
      letter-spacing: 0.4em;
      font-size: 20px;
    }
    .hint {
      color: #5f6368;
      margin-top: 0;
    }
    .error {
      color: #b3261e;
    }
  `,
})
export class OtpDialogComponent {
  private readonly data = inject<OtpDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<MatDialogRef<OtpDialogComponent, OtpOutcome>>(MatDialogRef);

  protected readonly payment = signal(this.data.payment);
  protected readonly sending = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly otp = new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/^\d{6}$/)] });
  /** [formGroup] sur la balise form : sans directive de formulaire, « Valider » ferait une soumission native */
  protected readonly form = new FormGroup({ otp: this.otp });

  protected send(): void {
    if (this.sending() || this.otp.invalid) {
      return;
    }
    const code = this.otp.value;
    this.otp.reset();
    this.sending.set(true);
    this.error.set(null);
    this.data.submit(code).subscribe({
      next: (payment) => {
        this.sending.set(false);
        if (payment.status === 'EN_ATTENTE' && payment.pendingReason === 'OTP_REQUIRED') {
          // Mauvais code : il reste des essais
          this.payment.set(payment);
          this.error.set('Code incorrect. Vérifiez le SMS et réessayez.');
        } else {
          this.dialogRef.close({ kind: 'payment', payment });
        }
      },
      error: (error: unknown) => {
        this.sending.set(false);
        const apiError = toApiError(error);
        if (apiError.outcomeUnknown) {
          this.dialogRef.close({ kind: 'unknown' });
        } else {
          this.error.set(apiError.message);
        }
      },
    });
  }

  protected cancel(): void {
    this.dialogRef.close({ kind: 'dismissed' });
  }
}
