import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatTableModule } from '@angular/material/table';
import { RouterLink } from '@angular/router';
import { MoneyPipe, toApiError } from '@cartati/shared';
import { Reconciliation, ReconciliationsService } from '@cartati/shared/api/issuer';
import { RECONCILIATION_STATUS_LABELS, groupDiscrepancies, reconciliationSummary, totalsDiffer } from './reconciliation-view';

/** Détail d'une réconciliation : totaux du fichier et de l'émetteur, puis les écarts par type (PAN masqué). */
@Component({
  selector: 'ct-reconciliation-detail-page',
  standalone: true,
  imports: [RouterLink, DatePipe, MatButtonModule, MatCardModule, MatTableModule, MoneyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="ct-page">
      <a mat-button routerLink="/reconciliations">← Réconciliations</a>
      @if (error()) {
        <p class="error" role="alert" data-testid="reconciliation-error">{{ error() }}</p>
      }
      @if (reconciliation(); as r) {
        <h1>Fichier {{ r.issuerId }} · {{ r.businessDate }} · n° {{ r.sequence }}</h1>
        <p [class]="'st-' + r.status" data-testid="reconciliation-status">{{ statusLabels[r.status] }} · {{ summary(r) }}</p>
        <p class="muted">
          Période {{ r.periodStart | date: 'dd/MM HH:mm' : 'UTC' }} → {{ r.periodEnd | date: 'dd/MM HH:mm' : 'UTC' }} (UTC),
          réconciliée le {{ r.reconciledAt | date: 'dd/MM/yyyy HH:mm:ss' : 'UTC' }}. Fichier <span class="ct-mono">{{ r.fileId }}</span>.
        </p>

        <mat-card>
          <mat-card-content>
            <table class="totals" data-testid="reconciliation-totals">
              <thead>
                <tr><th></th><th>Fichier du switch</th><th>Émetteur</th></tr>
              </thead>
              <tbody>
                <tr><th>Lignes</th><td>{{ r.fileLineCount }}</td><td>{{ r.issuerLineCount }}</td></tr>
                <tr><th>Captures</th><td class="ct-amount">{{ r.fileCaptureTotal | money }}</td><td class="ct-amount">{{ r.issuerCaptureTotal | money }}</td></tr>
                <tr><th>Remboursements</th><td class="ct-amount">{{ r.fileRefundTotal | money }}</td><td class="ct-amount">{{ r.issuerRefundTotal | money }}</td></tr>
              </tbody>
            </table>
            @if (differ()) {
              <p class="error" data-testid="reconciliation-totals-differ">Les totaux du fichier et de l'émetteur diffèrent.</p>
            }
          </mat-card-content>
        </mat-card>

        @for (group of groups(); track group.type) {
          <h2>{{ group.label }} ({{ group.items.length }})</h2>
          <table mat-table [dataSource]="group.items" [attr.data-testid]="'discrepancies-' + group.type">
            <ng-container matColumnDef="operation">
              <th mat-header-cell *matHeaderCellDef>Opération</th>
              <td mat-cell *matCellDef="let d">
                {{ d.lineType === 'REFUND' ? 'Remboursement' : 'Capture' }}
                <div class="ct-mono" data-testid="discrepancy-tx">{{ d.transactionId }}</div>
                @if (d.refundId) {
                  <div class="ct-mono muted">{{ d.refundId }}</div>
                }
              </td>
            </ng-container>
            <ng-container matColumnDef="card">
              <th mat-header-cell *matHeaderCellDef>Carte · commerçant</th>
              <td mat-cell *matCellDef="let d">{{ d.maskedPan ?? '—' }}<div class="muted">{{ d.merchantId ?? '' }}</div></td>
            </ng-container>
            <ng-container matColumnDef="fileAmount">
              <th mat-header-cell *matHeaderCellDef>Fichier</th>
              <td mat-cell *matCellDef="let d" class="ct-amount">{{ d.fileAmount === undefined ? '—' : (d.fileAmount | money) }}</td>
            </ng-container>
            <ng-container matColumnDef="issuerAmount">
              <th mat-header-cell *matHeaderCellDef>Émetteur</th>
              <td mat-cell *matCellDef="let d" class="ct-amount">{{ d.issuerAmount === undefined ? '—' : (d.issuerAmount | money) }}</td>
            </ng-container>
            <tr mat-header-row *matHeaderRowDef="columns"></tr>
            <tr mat-row *matRowDef="let row; columns: columns"></tr>
          </table>
        } @empty {
          @if (r.status === 'COMPLETED') {
            <p class="ok" data-testid="reconciliation-no-gap">Aucun écart : le fichier du switch et les opérations de l'émetteur concordent.</p>
          }
        }
      }
    </section>
  `,
  styles: `
    .totals { border-collapse: collapse; }
    .totals th, .totals td { padding: 4px 16px 4px 0; text-align: left; }
    .totals thead th { color: #5f6368; font-weight: 500; }
    table[mat-table] { width: 100%; margin-bottom: 16px; }
    .muted { color: #5f6368; font-size: 0.85rem; }
    .error, .st-INVALID_FILE { color: #b3261e; }
    .ok, .st-COMPLETED { color: #1b5e20; }
  `,
})
export class ReconciliationDetailPageComponent implements OnInit {
  private readonly api = inject(ReconciliationsService);

  /** Paramètre de route (withComponentInputBinding) */
  readonly reconciliationId = input.required<string>();

  protected readonly statusLabels = RECONCILIATION_STATUS_LABELS;
  protected readonly summary = reconciliationSummary;
  protected readonly columns = ['operation', 'card', 'fileAmount', 'issuerAmount'];
  protected readonly reconciliation = signal<Reconciliation | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly groups = computed(() => groupDiscrepancies(this.reconciliation()?.discrepancies));
  protected readonly differ = computed(() => {
    const r = this.reconciliation();
    return r !== null && totalsDiffer(r);
  });

  ngOnInit(): void {
    this.api.getReconciliation({ reconciliationId: this.reconciliationId() }).subscribe({
      next: (reconciliation) => this.reconciliation.set(reconciliation),
      error: (error: unknown) => this.error.set(toApiError(error).message),
    });
  }
}
