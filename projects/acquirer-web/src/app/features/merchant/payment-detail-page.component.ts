import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import {
  MoneyPipe,
  PENDING_REASON_LABELS,
  REFUSAL_MESSAGES,
  TRANSACTION_STATUS_LABELS,
  centsToDecimalString,
  tryToCents,
} from '@cartati/shared';
import { StatusChange } from '@cartati/shared/api/acquirer';
import { refundAmountProblem } from './payment-actions';
import { PaymentDetailStore } from './payment-detail.store';

/** Détail d'une transaction : historique des statuts, remboursements, annulation, capture, remboursement. */
@Component({
  selector: 'ct-payment-detail-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    DatePipe,
    MatCardModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
    MoneyPipe,
  ],
  providers: [PaymentDetailStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './payment-detail-page.component.html',
  styles: `
    :host { display: block; padding-top: 16px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px; align-items: start; }
    mat-card { padding: 16px; }
    dl { display: grid; grid-template-columns: max-content 1fr; gap: 6px 16px; margin: 0; }
    dt { color: #5f6368; }
    dd { margin: 0; }
    .tx { font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace; font-size: 0.85rem; word-break: break-all; }
    .history { list-style: none; padding: 0; margin: 0; }
    .history li { padding: 6px 0; border-bottom: 1px solid #e0e0e0; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
    .refund { display: flex; flex-direction: column; gap: 4px; margin-top: 16px; }
    .error { color: #b3261e; }
    .notice { color: #1b5e20; }
  `,
})
export class PaymentDetailPageComponent {
  protected readonly store = inject(PaymentDetailStore);
  protected readonly statusLabels = TRANSACTION_STATUS_LABELS;

  /** Paramètre de route :transactionId (withComponentInputBinding) */
  readonly transactionId = input.required<string>();

  /** Action irréversible en attente de confirmation */
  protected readonly confirming = signal<'cancel' | 'capture' | null>(null);
  protected readonly refundOpen = signal(false);
  protected readonly refundProblem = signal<string | null>(null);
  protected readonly refundForm = new FormGroup({
    amount: new FormControl('', { nonNullable: true }),
    reason: new FormControl('', { nonNullable: true }),
  });

  protected readonly history = computed<readonly StatusChange[]>(() => this.store.payment()?.statusHistory ?? []);

  constructor() {
    effect(() => {
      const transactionId = this.transactionId();
      untracked(() => this.store.load(transactionId));
    });
  }

  protected changeLabel(change: StatusChange): string {
    const label = this.statusLabels[change.status];
    if (change.refusalCode) {
      return `${label} · ${REFUSAL_MESSAGES[change.refusalCode]}`;
    }
    return change.pendingReason ? `${label} · ${PENDING_REASON_LABELS[change.pendingReason]}` : label;
  }

  protected confirm(action: 'cancel' | 'capture'): void {
    this.confirming.set(null);
    if (action === 'cancel') {
      this.store.cancel();
    } else {
      this.store.capture();
    }
  }

  protected openRefund(): void {
    // Proposé par défaut : tout le restant remboursable (modifiable pour un remboursement partiel)
    this.refundForm.setValue({ amount: centsToDecimalString(this.store.refundable()).replace('.', ','), reason: '' });
    this.refundProblem.set(null);
    this.refundOpen.set(true);
  }

  protected submitRefund(): void {
    const { amount, reason } = this.refundForm.getRawValue();
    const cents = tryToCents(amount);
    const problem = refundAmountProblem(cents, this.store.refundable());
    this.refundProblem.set(problem);
    if (problem || cents === null) {
      return;
    }
    // Le formulaire reste ouvert en cas d'échec : un nouvel essai garde le même refundId (un seul crédit)
    this.store.refund(cents, reason, () => this.refundOpen.set(false));
  }
}
