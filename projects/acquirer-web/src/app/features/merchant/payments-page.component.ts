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
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MoneyPipe, REFUSAL_MESSAGES, TRANSACTION_STATUS_LABELS, toApiError } from '@cartati/shared';
import { Payment, PaymentPage, PaymentsService, TransactionStatus } from '@cartati/shared/api/acquirer';
import { Subscription } from 'rxjs';
import { EMPTY_FILTERS, PAGE_SIZES, PaymentFilters, filterErrors, filtersFromQuery, filtersToQuery, toListParams } from './payment-filters';

/** Liste paginée et filtrable des transactions du commerçant (filtres portés par l'URL). */
@Component({
  selector: 'ct-payments-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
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
  templateUrl: './payments-page.component.html',
  styles: `
    .filters { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: baseline; padding-top: 16px; }
    .filters mat-form-field { width: 170px; }
    .filters .actions { display: flex; gap: 8px; }
    table { width: 100%; }
    .tx { font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace; font-size: 0.8rem; }
    .error { color: #b3261e; }
    .empty { padding: 24px 0; color: #5f6368; }
    .status-REFUSEE, .status-ANNULEE { color: #b3261e; }
    .status-AUTORISEE, .status-CAPTUREE { color: #1b5e20; }
    .status-EN_ATTENTE { color: #8a5300; }
  `,
})
export class PaymentsPageComponent implements OnInit {
  private readonly api = inject(PaymentsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly statuses = Object.values(TransactionStatus);
  protected readonly statusLabels = TRANSACTION_STATUS_LABELS;
  protected readonly pageSizes = PAGE_SIZES;
  protected readonly columns = ['createdAt', 'transactionId', 'amount', 'status', 'channel', 'maskedPan'];

  protected readonly page = signal<PaymentPage | null>(null);
  protected readonly filters = signal<PaymentFilters>(EMPTY_FILTERS);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly formErrors = signal<string[]>([]);

  protected readonly form = new FormGroup({
    status: new FormControl<TransactionStatus | ''>('', { nonNullable: true }),
    from: new FormControl('', { nonNullable: true }),
    to: new FormControl('', { nonNullable: true }),
    minAmount: new FormControl('', { nonNullable: true }),
    maxAmount: new FormControl('', { nonNullable: true }),
  });

  private request?: Subscription;

  ngOnInit(): void {
    this.route.queryParams.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((query) => {
      const filters = filtersFromQuery(query);
      this.filters.set(filters);
      this.form.setValue({
        status: filters.status,
        from: filters.from,
        to: filters.to,
        minAmount: filters.minAmount,
        maxAmount: filters.maxAmount,
      });
      this.load(filters);
    });
  }

  protected apply(): void {
    const filters: PaymentFilters = { ...this.filters(), ...this.form.getRawValue(), page: 0 };
    const errors = filterErrors(filters);
    this.formErrors.set(errors);
    if (errors.length === 0) {
      this.navigate(filters);
    }
  }

  protected reset(): void {
    this.formErrors.set([]);
    this.navigate({ ...EMPTY_FILTERS, size: this.filters().size });
  }

  protected onPage(event: PageEvent): void {
    this.navigate({ ...this.filters(), page: event.pageIndex, size: event.pageSize });
  }

  protected label(status: TransactionStatus): string {
    return this.statusLabels[status];
  }

  protected refusal(payment: Payment): string {
    return payment.refusalCode ? REFUSAL_MESSAGES[payment.refusalCode] : '';
  }

  private navigate(filters: PaymentFilters): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: filtersToQuery(filters) });
  }

  private load(filters: PaymentFilters): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.request = this.api.listPayments(toListParams(filters)).subscribe({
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
