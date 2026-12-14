import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { ActivatedRoute, Router } from '@angular/router';
import { MoneyPipe, toApiError } from '@cartati/shared';
import { TransactionPage, TransactionStatus, TransactionView, TransactionsService } from '@cartati/shared/api/switch';
import { Subscription } from 'rxjs';
import { ConsoleConfigService } from '../../core/console-config';
import {
  EMPTY_FILTERS,
  JournalFilters,
  PAGE_SIZES,
  filterErrors,
  filtersFromQuery,
  filtersToQuery,
  latencyLabel,
  outcomeLabel,
  reversalLabel,
  statusLabel,
  toListParams,
} from './journal-filters';

/**
 * Journal des transactions du switch (PAN masqué) : recherche par transactionId et filtres, latence de
 * l'émetteur, état du reversal, lien vers les traces Jaeger de la transaction.
 */
@Component({
  selector: 'ct-journal-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    DatePipe,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatTableModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MoneyPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './journal-page.component.html',
  styles: `
    .filters { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: baseline; }
    .filters mat-form-field { width: 170px; }
    .filters .wide { width: 330px; }
    .filters .actions { display: flex; gap: 8px; }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; }
    .tx { font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace; font-size: 0.78rem; }
    .muted { color: #5f6368; font-size: 0.8rem; }
    .error { color: #b3261e; }
    .empty { padding: 24px 0; color: #5f6368; }
    .status-REFUSEE, .status-ANNULEE { color: #b3261e; }
    .status-AUTORISEE, .status-CAPTUREE, .status-REMBOURSEE { color: #1b5e20; }
    .status-EN_ATTENTE { color: #8a5300; }
  `,
})
export class JournalPageComponent implements OnInit {
  private readonly api = inject(TransactionsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly config = inject(ConsoleConfigService);

  protected readonly statuses = Object.values(TransactionStatus);
  protected readonly pageSizes = PAGE_SIZES;
  protected readonly columns = ['createdAt', 'transactionId', 'amount', 'status', 'issuerId', 'merchantId', 'channel', 'maskedPan', 'latency', 'reversal', 'trace'];
  protected readonly statusLabel = statusLabel;
  protected readonly outcomeLabel = outcomeLabel;
  protected readonly reversalLabel = reversalLabel;
  protected readonly latencyLabel = latencyLabel;

  protected readonly page = signal<TransactionPage | null>(null);
  protected readonly filters = signal<JournalFilters>(EMPTY_FILTERS);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly formErrors = signal<string[]>([]);

  protected readonly form = new FormGroup({
    transactionId: new FormControl('', { nonNullable: true }),
    status: new FormControl<TransactionStatus | ''>('', { nonNullable: true }),
    issuerId: new FormControl('', { nonNullable: true }),
    merchantId: new FormControl('', { nonNullable: true }),
    from: new FormControl('', { nonNullable: true }),
    to: new FormControl('', { nonNullable: true }),
  });

  private request?: Subscription;

  ngOnInit(): void {
    this.route.queryParams.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((query) => {
      const filters = filtersFromQuery(query);
      this.filters.set(filters);
      this.form.setValue({
        transactionId: filters.transactionId,
        status: filters.status,
        issuerId: filters.issuerId,
        merchantId: filters.merchantId,
        from: filters.from,
        to: filters.to,
      });
      this.load(filters);
    });
  }

  protected apply(): void {
    const filters: JournalFilters = { ...this.filters(), ...this.form.getRawValue(), page: 0 };
    const errors = filterErrors(filters);
    this.formErrors.set(errors);
    if (errors.length === 0) {
      // Même URL (ex. « Actualiser ») : la navigation est ignorée par le routeur, on recharge directement
      const query = filtersToQuery(filters);
      const same = JSON.stringify(query) === JSON.stringify(filtersToQuery(this.filters()));
      if (same) {
        this.load(filters);
      } else {
        this.navigate(filters);
      }
    }
  }

  protected reset(): void {
    this.formErrors.set([]);
    this.navigate({ ...EMPTY_FILTERS, size: this.filters().size });
  }

  protected onPage(event: PageEvent): void {
    this.navigate({ ...this.filters(), page: event.pageIndex, size: event.pageSize });
  }

  protected traceUrl(transaction: TransactionView): string {
    return this.config.traceSearchUrl(transaction.transactionId);
  }

  private navigate(filters: JournalFilters): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: filtersToQuery(filters) });
  }

  private load(filters: JournalFilters): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.request = this.api.listTransactions(toListParams(filters)).subscribe({
      next: (page) => {
        this.page.set(page);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.error.set(toApiError(error).message);
      },
    });
  }
}
