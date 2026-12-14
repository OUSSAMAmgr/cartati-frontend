import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { MatTabsModule } from '@angular/material/tabs';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { toApiError } from '@cartati/shared';
import { MerchantContext } from '../../core/merchant-context';

/** Espace commerçant (/merchant, rôle MERCHANT) : transactions et relevé journalier. */
@Component({
  selector: 'ct-merchant-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, MatTabsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="ct-page wide">
      <h1 data-testid="merchant-name">Espace commerçant · {{ merchants.merchant()?.name ?? '…' }}</h1>
      @if (error()) {
        <p class="error" role="alert">{{ error() }}</p>
      }
      <nav mat-tab-nav-bar [tabPanel]="panel" mat-stretch-tabs="false">
        <a mat-tab-link routerLink="/merchant" [routerLinkActiveOptions]="{ exact: true }" routerLinkActive #list="routerLinkActive" [active]="list.isActive" data-testid="nav-payments">Transactions</a>
        <a mat-tab-link routerLink="/merchant/statement" routerLinkActive #statement="routerLinkActive" [active]="statement.isActive" data-testid="nav-statement">Relevé du jour</a>
      </nav>
      <mat-tab-nav-panel #panel>
        <router-outlet />
      </mat-tab-nav-panel>
    </section>
  `,
  styles: `
    .wide { max-width: 1200px; }
    h1 { font-size: 1.5rem; margin: 0 0 12px; }
    .error { color: #b3261e; }
  `,
})
export class MerchantShellComponent implements OnInit {
  protected readonly merchants = inject(MerchantContext);
  protected readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.merchants.load().subscribe({
      error: (error: unknown) => {
        const apiError = toApiError(error);
        this.error.set(apiError.status === 404 ? "Aucun commerçant n'est associé à ce compte." : apiError.message);
      },
    });
  }
}
