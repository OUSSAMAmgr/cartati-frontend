import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTableModule } from '@angular/material/table';
import { MoneyPipe, TRANSACTION_STATUS_LABELS, toApiError } from '@cartati/shared';
import { DailyStatement, StatementsService, StatusTotal, TransactionStatus } from '@cartati/shared/api/acquirer';
import { Observable, Subscription } from 'rxjs';
import { MerchantContext } from '../../core/merchant-context';
import { downloadText, orderedTotals, paymentCount, statementFileName, todayUtc } from './statement';

/** Relevé journalier (journée UTC) : totaux par statut, remboursements, net, et export CSV de l'acquéreur. */
@Component({
  selector: 'ct-statement-page',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe, MatButtonModule, MatFormFieldModule, MatInputModule, MatProgressBarModule, MatTableModule, MoneyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bar">
      <mat-form-field appearance="outline" subscriptSizing="dynamic">
        <mat-label>Journée (UTC)</mat-label>
        <input matInput type="date" [formControl]="day" data-testid="statement-date" (change)="load()" />
      </mat-form-field>
      <button mat-stroked-button type="button" [disabled]="exporting() || !statement()" data-testid="statement-csv" (click)="exportCsv()">
        Exporter en CSV
      </button>
    </div>
    @if (loading()) {
      <mat-progress-bar mode="indeterminate" />
    }
    @if (error()) {
      <p class="error" role="alert" data-testid="statement-error">{{ error() }}</p>
    }
    @if (statement(); as st) {
      <table mat-table [dataSource]="totals()" data-testid="statement-table">
        <ng-container matColumnDef="status">
          <th mat-header-cell *matHeaderCellDef>Statut</th>
          <td mat-cell *matCellDef="let t">{{ label(t.status) }}</td>
        </ng-container>
        <ng-container matColumnDef="count">
          <th mat-header-cell *matHeaderCellDef>Nombre</th>
          <td mat-cell *matCellDef="let t" [attr.data-testid]="'count-' + t.status">{{ t.count }}</td>
        </ng-container>
        <ng-container matColumnDef="amount">
          <th mat-header-cell *matHeaderCellDef>Montant</th>
          <td mat-cell *matCellDef="let t" class="ct-amount" [attr.data-testid]="'amount-' + t.status">{{ t.amount | money }}</td>
        </ng-container>
        <tr mat-header-row *matHeaderRowDef="columns"></tr>
        <tr mat-row *matRowDef="let row; columns: columns"></tr>
      </table>
      <dl class="summary">
        <dt>Paiements du jour</dt>
        <dd data-testid="statement-count">{{ count() }}</dd>
        <dt>Remboursé ce jour</dt>
        <dd class="ct-amount" data-testid="statement-refunded">{{ st.refundedAmount | money }}</dd>
        <dt>Net (capturé − remboursé)</dt>
        <dd class="ct-amount" data-testid="statement-net">{{ st.netAmount | money }}</dd>
        <dt>Édité le</dt>
        <dd>{{ st.generatedAt | date: 'dd/MM/yyyy HH:mm:ss' }}</dd>
      </dl>
    }
  `,
  styles: `
    :host { display: block; padding-top: 16px; }
    .bar { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; margin-bottom: 12px; }
    table { width: 100%; max-width: 640px; }
    .summary { display: grid; grid-template-columns: max-content max-content; gap: 6px 24px; margin-top: 16px; }
    dt { color: #5f6368; }
    dd { margin: 0; }
    .error { color: #b3261e; }
  `,
})
export class StatementPageComponent implements OnInit {
  private readonly api = inject(StatementsService);
  private readonly merchants = inject(MerchantContext);

  protected readonly labels = TRANSACTION_STATUS_LABELS;
  protected readonly columns = ['status', 'count', 'amount'];
  protected readonly day = new FormControl(todayUtc(), { nonNullable: true });
  protected readonly statement = signal<DailyStatement | null>(null);
  protected readonly totals = signal<StatusTotal[]>([]);
  protected readonly count = signal(0);
  protected readonly loading = signal(false);
  protected readonly exporting = signal(false);
  protected readonly error = signal<string | null>(null);

  private request?: Subscription;

  ngOnInit(): void {
    this.load();
  }

  protected label(status: TransactionStatus): string {
    return this.labels[status];
  }

  protected load(): void {
    const date = this.day.value;
    if (!date) {
      return;
    }
    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.request = this.api.getDailyStatement({ date }).subscribe({
      next: (statement) => {
        this.statement.set(statement);
        this.totals.set(orderedTotals(statement));
        this.count.set(paymentCount(statement));
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.statement.set(null);
        this.error.set(toApiError(error).message);
      },
    });
  }

  /** Le CSV est produit par l'acquéreur (Accept: text/csv) : une ligne par paiement du jour, montants en centimes. */
  protected exportCsv(): void {
    const date = this.day.value;
    this.exporting.set(true);
    const csv = this.api.getDailyStatement({ date }, 'body', false, { httpHeaderAccept: 'text/csv' }) as unknown as Observable<string>;
    csv.subscribe({
      next: (text) => {
        this.exporting.set(false);
        downloadText(text, statementFileName(this.merchants.merchant()?.merchantId ?? 'commercant', date));
      },
      error: (error: unknown) => {
        this.exporting.set(false);
        this.error.set(toApiError(error).message);
      },
    });
  }
}
