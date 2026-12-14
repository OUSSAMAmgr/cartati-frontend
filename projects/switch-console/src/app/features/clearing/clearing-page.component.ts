import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTableModule } from '@angular/material/table';
import { Router } from '@angular/router';
import { AuthSession, MoneyPipe, toApiError, withoutRetry } from '@cartati/shared';
import { ReconciliationsService } from '@cartati/shared/api/issuer';
import { ClearingFile, ClearingService } from '@cartati/shared/api/switch';
import { Role } from '@cartati/shared/api/user';
import { Observable, Subscription } from 'rxjs';
import { TRIGGER_LABELS, clearingFileName, downloadText, isDay, newestFirst, shortChecksum, toRunRequest } from './clearing-view';

/**
 * Compensation (équipe B) : fichiers produits par le switch (planifiés à 23:01 UTC ou manuels), production
 * manuelle de la journée en cours, téléchargement du CSV. L'administrateur peut aussi relancer la
 * réconciliation de l'émetteur pour un fichier (si l'annonce Kafka s'est perdue).
 */
@Component({
  selector: 'ct-clearing-page',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe, MatButtonModule, MatCardModule, MatFormFieldModule, MatInputModule, MatProgressBarModule, MatTableModule, MoneyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="ct-page wide-page">
      <h1>Compensation</h1>

      <form [formGroup]="form" class="filters" (ngSubmit)="load()" data-testid="clearing-filters">
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Journée (UTC)</mat-label>
          <input matInput type="date" formControlName="businessDate" data-testid="clearing-date" />
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Émetteur</mat-label>
          <input matInput formControlName="issuerId" spellcheck="false" data-testid="clearing-issuer" />
        </mat-form-field>
        <button mat-stroked-button type="submit" data-testid="clearing-search">Afficher</button>
        <span class="ct-spacer"></span>
        <button mat-flat-button color="primary" type="button" [disabled]="running()" (click)="run()" data-testid="clearing-run">
          Produire le fichier maintenant
        </button>
      </form>
      <p class="muted">
        « Produire » compense la journée choisie (par défaut la journée en cours jusqu'à maintenant) ; chaque fichier
        est annoncé à l'émetteur par Kafka, qui le réconcilie.
      </p>

      @if (loading() || running()) {
        <mat-progress-bar mode="indeterminate" />
      }
      @if (notice()) {
        <p class="info" role="status" data-testid="clearing-notice">{{ notice() }}</p>
      }
      @if (error()) {
        <p class="error" role="alert" data-testid="clearing-error">{{ error() }}</p>
      }

      @if (files().length === 0 && !loading()) {
        <p class="muted" data-testid="clearing-empty">Aucun fichier pour ces critères.</p>
      } @else {
        <div class="table-wrap">
          <table mat-table [dataSource]="files()" data-testid="clearing-table">
            <ng-container matColumnDef="generatedAt">
              <th mat-header-cell *matHeaderCellDef>Produit le (UTC)</th>
              <td mat-cell *matCellDef="let f">{{ f.generatedAt | date: 'dd/MM HH:mm:ss' : 'UTC' }}</td>
            </ng-container>
            <ng-container matColumnDef="file">
              <th mat-header-cell *matHeaderCellDef>Journée · n°</th>
              <td mat-cell *matCellDef="let f">{{ f.businessDate }} · {{ f.sequence }}<div class="muted">{{ trigger(f) }}</div></td>
            </ng-container>
            <ng-container matColumnDef="issuerId">
              <th mat-header-cell *matHeaderCellDef>Émetteur</th>
              <td mat-cell *matCellDef="let f">{{ f.issuerId }}</td>
            </ng-container>
            <ng-container matColumnDef="captures">
              <th mat-header-cell *matHeaderCellDef>Captures</th>
              <td mat-cell *matCellDef="let f" class="ct-amount" data-testid="file-captures">{{ f.captureCount }} · {{ f.captureTotal | money }}</td>
            </ng-container>
            <ng-container matColumnDef="refunds">
              <th mat-header-cell *matHeaderCellDef>Remboursements</th>
              <td mat-cell *matCellDef="let f" class="ct-amount" data-testid="file-refunds">{{ f.refundCount }} · {{ f.refundTotal | money }}</td>
            </ng-container>
            <ng-container matColumnDef="net">
              <th mat-header-cell *matHeaderCellDef>Net</th>
              <td mat-cell *matCellDef="let f" class="ct-amount" data-testid="file-net">{{ f.netAmount | money }}</td>
            </ng-container>
            <ng-container matColumnDef="checksum">
              <th mat-header-cell *matHeaderCellDef>SHA-256</th>
              <td mat-cell *matCellDef="let f" class="ct-mono" [attr.title]="f.checksum">{{ checksum(f.checksum) }}</td>
            </ng-container>
            <ng-container matColumnDef="actions">
              <th mat-header-cell *matHeaderCellDef></th>
              <td mat-cell *matCellDef="let f" class="actions">
                <button mat-button type="button" (click)="download(f)" data-testid="file-download">CSV</button>
                @if (isAdmin()) {
                  <button mat-button type="button" [disabled]="reconciling() === f.fileId" (click)="reconcile(f)" data-testid="file-reconcile">
                    Réconcilier
                  </button>
                }
              </td>
            </ng-container>
            <tr mat-header-row *matHeaderRowDef="columns"></tr>
            <tr mat-row *matRowDef="let row; columns: columns" [attr.data-testid]="'file-row-' + row.fileId"></tr>
          </table>
        </div>
      }
    </section>
  `,
  styles: `
    .filters { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: baseline; }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; }
    .actions { white-space: nowrap; }
    .muted { color: #5f6368; font-size: 0.85rem; }
    .error { color: #b3261e; }
    .info { color: #1b5e20; }
  `,
})
export class ClearingPageComponent implements OnInit {
  private readonly api = inject(ClearingService);
  private readonly reconciliations = inject(ReconciliationsService);
  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);

  protected readonly columns = ['generatedAt', 'file', 'issuerId', 'captures', 'refunds', 'net', 'checksum', 'actions'];
  protected readonly trigger = (file: ClearingFile) => TRIGGER_LABELS[file.trigger];
  protected readonly checksum = shortChecksum;
  protected readonly isAdmin = computed(() => this.session.roles().includes(Role.ADMIN));

  protected readonly files = signal<ClearingFile[]>([]);
  protected readonly loading = signal(false);
  protected readonly running = signal(false);
  protected readonly reconciling = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);

  protected readonly form = new FormGroup({
    businessDate: new FormControl('', { nonNullable: true }),
    issuerId: new FormControl('', { nonNullable: true }),
  });

  private request?: Subscription;

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    const { businessDate, issuerId } = toRunRequest(this.form.controls.businessDate.value, this.form.controls.issuerId.value);
    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.request = this.api.listClearingFiles({ businessDate, issuerId }).subscribe({
      next: (files) => {
        this.loading.set(false);
        this.files.set(newestFirst(files));
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.error.set(toApiError(error).message);
      },
    });
  }

  /** Production manuelle : jamais rejouée automatiquement (chaque appel produit un fichier de plus). */
  protected run(): void {
    if (this.running()) {
      return;
    }
    const date = this.form.controls.businessDate.value;
    const request = toRunRequest(date, this.form.controls.issuerId.value);
    this.running.set(true);
    this.notice.set(null);
    this.error.set(null);
    this.api.runClearing({ clearingRunRequest: request }, 'body', false, { context: withoutRetry() }).subscribe({
      next: (produced) => {
        this.running.set(false);
        const day = isDay(date) ? date : 'la journée en cours';
        this.notice.set(
          produced.length === 0
            ? `Aucun fichier produit pour ${day}.`
            : `${produced.length} fichier(s) produit(s) pour ${day} : ${produced.map((f) => `${f.issuerId} n° ${f.sequence}`).join(', ')}.`,
        );
        this.load();
      },
      error: (error: unknown) => {
        this.running.set(false);
        this.error.set(toApiError(error).message);
      },
    });
  }

  protected download(file: ClearingFile): void {
    this.error.set(null);
    const csv = this.api.downloadClearingFile({ fileId: file.fileId }, 'body', false, { httpHeaderAccept: 'text/csv' }) as unknown as Observable<string>;
    csv.subscribe({
      next: (text) => downloadText(text, clearingFileName(file)),
      error: (error: unknown) => this.error.set(toApiError(error).message),
    });
  }

  /** Réconciliation chez l'émetteur (idempotente par fichier : un fichier déjà traité renvoie son résultat). */
  protected reconcile(file: ClearingFile): void {
    this.reconciling.set(file.fileId);
    this.error.set(null);
    this.reconciliations.runReconciliation({ reconciliationRunRequest: { fileId: file.fileId } }, 'body', false, { context: withoutRetry() }).subscribe({
      next: (reconciliation) => {
        this.reconciling.set(null);
        void this.router.navigate(['/reconciliations', reconciliation.reconciliationId]);
      },
      error: (error: unknown) => {
        this.reconciling.set(null);
        this.error.set(toApiError(error).message);
      },
    });
  }
}
