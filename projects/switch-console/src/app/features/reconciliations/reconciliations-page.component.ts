import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTableModule } from '@angular/material/table';
import { RouterLink } from '@angular/router';
import { toApiError } from '@cartati/shared';
import { Reconciliation, ReconciliationsService } from '@cartati/shared/api/issuer';
import { Subscription } from 'rxjs';
import { isDay } from '../clearing/clearing-view';
import { RECONCILIATION_STATUS_LABELS, reconciliationSummary } from './reconciliation-view';

/**
 * Réconciliations faites par l'émetteur (équipe C) à la réception de chaque fichier de compensation, de la plus
 * récente à la plus ancienne. Rôles AGENT, ADMIN (issuer.yaml) : la console l'affiche à l'administrateur.
 */
@Component({
  selector: 'ct-reconciliations-page',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, DatePipe, MatButtonModule, MatFormFieldModule, MatInputModule, MatProgressBarModule, MatTableModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="ct-page wide-page">
      <h1>Réconciliations de l'émetteur</h1>
      <form class="filters" (ngSubmit)="load()">
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Journée (UTC)</mat-label>
          <input matInput type="date" [formControl]="businessDate" data-testid="reconciliations-date" />
        </mat-form-field>
        <button mat-stroked-button type="submit" data-testid="reconciliations-search">Actualiser</button>
      </form>
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" />
      }
      @if (error()) {
        <p class="error" role="alert" data-testid="reconciliations-error">{{ error() }}</p>
      }
      @if (items().length === 0 && !loading()) {
        <p class="muted" data-testid="reconciliations-empty">Aucune réconciliation pour cette journée.</p>
      } @else {
        <table mat-table [dataSource]="items()" data-testid="reconciliations-table">
          <ng-container matColumnDef="reconciledAt">
            <th mat-header-cell *matHeaderCellDef>Réconciliée le (UTC)</th>
            <td mat-cell *matCellDef="let r">{{ r.reconciledAt | date: 'dd/MM HH:mm:ss' : 'UTC' }}</td>
          </ng-container>
          <ng-container matColumnDef="file">
            <th mat-header-cell *matHeaderCellDef>Fichier</th>
            <td mat-cell *matCellDef="let r">{{ r.issuerId }} · {{ r.businessDate }} · n° {{ r.sequence }}</td>
          </ng-container>
          <ng-container matColumnDef="status">
            <th mat-header-cell *matHeaderCellDef>Statut</th>
            <td mat-cell *matCellDef="let r" [class]="'st-' + r.status">{{ statusLabel(r) }}</td>
          </ng-container>
          <ng-container matColumnDef="summary">
            <th mat-header-cell *matHeaderCellDef>Résultat</th>
            <td mat-cell *matCellDef="let r" [class.gap]="r.discrepancyCount > 0" data-testid="reconciliation-summary">{{ summary(r) }}</td>
          </ng-container>
          <ng-container matColumnDef="link">
            <th mat-header-cell *matHeaderCellDef></th>
            <td mat-cell *matCellDef="let r">
              <a mat-button [routerLink]="['/reconciliations', r.reconciliationId]" data-testid="reconciliation-open">Détail</a>
            </td>
          </ng-container>
          <tr mat-header-row *matHeaderRowDef="columns"></tr>
          <tr mat-row *matRowDef="let row; columns: columns" [attr.data-testid]="'reconciliation-row-' + row.fileId"></tr>
        </table>
      }
    </section>
  `,
  styles: `
    .filters { display: flex; gap: 12px; align-items: baseline; }
    table { width: 100%; }
    .muted { color: #5f6368; }
    .error, .gap, .st-INVALID_FILE { color: #b3261e; }
    .st-COMPLETED { color: #1b5e20; }
  `,
})
export class ReconciliationsPageComponent implements OnInit {
  private readonly api = inject(ReconciliationsService);

  protected readonly columns = ['reconciledAt', 'file', 'status', 'summary', 'link'];
  protected readonly statusLabel = (r: Reconciliation) => RECONCILIATION_STATUS_LABELS[r.status];
  protected readonly summary = reconciliationSummary;
  protected readonly businessDate = new FormControl('', { nonNullable: true });
  protected readonly items = signal<Reconciliation[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);

  private request?: Subscription;

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    const day = this.businessDate.value;
    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.request = this.api.listReconciliations(isDay(day) ? { businessDate: day } : {}).subscribe({
      next: (items) => {
        this.loading.set(false);
        this.items.set(items);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.error.set(toApiError(error).message);
      },
    });
  }
}
