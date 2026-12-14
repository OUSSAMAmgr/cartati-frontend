import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { MoneyPipe, TRANSACTION_STATUS_LABELS, messageForCode, toApiError } from '@cartati/shared';
import { AccountsService, Operation, TransactionStatus } from '@cartati/shared/api/issuer';
import {
  InfiniteScrollCustomEvent,
  IonBadge,
  IonContent,
  IonHeader,
  IonInfiniteScroll,
  IonInfiniteScrollContent,
  IonItem,
  IonLabel,
  IonList,
  IonNote,
  IonRefresher,
  IonRefresherContent,
  IonSegment,
  IonSegmentButton,
  IonText,
  IonTitle,
  IonToolbar,
  RefresherCustomEvent,
  ViewWillEnter,
} from '@ionic/angular/standalone';
import { CardholderContext } from '../../core/cardholder-context';
import { OperationsFeed } from './operations-feed';

const STATUS_COLORS: Readonly<Record<TransactionStatus, string>> = {
  EN_ATTENTE: 'warning',
  AUTORISEE: 'primary',
  CAPTUREE: 'success',
  REFUSEE: 'danger',
  ANNULEE: 'medium',
  REMBOURSEE: 'tertiary',
};

/**
 * Opérations de paiement d'un compte (une ligne par transactionId) : défilement infini, tirer pour
 * rafraîchir. Montants reçus en centimes, affichés par le pipe money.
 */
@Component({
  selector: 'ct-operations-page',
  standalone: true,
  imports: [
    DatePipe, MoneyPipe, IonHeader, IonToolbar, IonTitle, IonContent, IonRefresher, IonRefresherContent, IonSegment,
    IonSegmentButton, IonLabel, IonList, IonItem, IonBadge, IonNote, IonText, IonInfiniteScroll, IonInfiniteScrollContent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-header>
      <ion-toolbar color="primary"><ion-title>Opérations</ion-title></ion-toolbar>
      @if (context.accounts().length > 1) {
        <ion-toolbar>
          <ion-segment [value]="accountId()" (ionChange)="select($event.detail.value)">
            @for (account of context.accounts(); track account.id) {
              <ion-segment-button [value]="account.id">
                <ion-label>{{ account.type === 'PREPAID' ? 'Prépayé' : 'Courant' }}</ion-label>
              </ion-segment-button>
            }
          </ion-segment>
        </ion-toolbar>
      }
    </ion-header>
    <ion-content>
      <ion-refresher slot="fixed" (ionRefresh)="refresh($event)"><ion-refresher-content /></ion-refresher>
      @if (error() || feed()?.error(); as message) {
        <ion-text color="danger"><p class="ion-padding" role="alert">{{ message }}</p></ion-text>
      }
      @if (feed(); as feed) {
        <ion-list lines="full" data-testid="operations">
          @for (operation of feed.items(); track operation.transactionId) {
            <ion-item [attr.data-testid]="'operation-' + operation.transactionId">
              <ion-label>
                <h2>{{ operation.merchantName || operation.merchantId }}</h2>
                <p>{{ operation.createdAt | date: 'dd/MM/yyyy HH:mm' }} · <span class="ct-pan">{{ operation.maskedPan }}</span></p>
                @if (operation.refusalCode) {
                  <p class="ct-error">{{ refusal(operation) }}</p>
                }
                @if (operation.refundedAmount) {
                  <p>Remboursé : {{ operation.refundedAmount | money: operation.currency }}</p>
                }
              </ion-label>
              <div slot="end" class="end">
                <span class="ct-amount">{{ operation.amount | money: operation.currency }}</span>
                <ion-badge [color]="statusColor(operation.status)">{{ statusLabel(operation.status) }}</ion-badge>
              </div>
            </ion-item>
          } @empty {
            @if (!feed.loading()) {
              <ion-item><ion-note>Aucune opération sur ce compte.</ion-note></ion-item>
            }
          }
        </ion-list>
        <ion-infinite-scroll [disabled]="feed.done()" (ionInfinite)="more($event)">
          <ion-infinite-scroll-content loadingText="Chargement…" />
        </ion-infinite-scroll>
      }
    </ion-content>
  `,
  styles: `
    .end { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
  `,
})
export class OperationsPageComponent implements ViewWillEnter {
  protected readonly context = inject(CardholderContext);
  private readonly accountsApi = inject(AccountsService);

  protected readonly accountId = signal<string | null>(null);
  protected readonly feed = signal<OperationsFeed | null>(null);
  protected readonly error = signal<string | null>(null);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.feed()?.dispose());
  }

  /** À chaque arrivée sur l'onglet : comptes à jour, puis première page du compte choisi */
  ionViewWillEnter(): void {
    this.context.load().subscribe({
      next: () => this.select(this.accountId() ?? this.context.accounts()[0]?.id ?? null),
      error: (error: unknown) => this.error.set(toApiError(error).message),
    });
  }

  protected select(value: unknown): void {
    const accountId = typeof value === 'string' ? value : null;
    this.feed()?.dispose();
    this.accountId.set(accountId);
    if (!accountId) {
      this.feed.set(null);
      return;
    }
    const feed = new OperationsFeed((page, size) => this.accountsApi.listOperations({ id: accountId, page, size }));
    this.feed.set(feed);
    void feed.refresh();
  }

  protected refresh(event: RefresherCustomEvent): void {
    void (this.feed()?.refresh() ?? Promise.resolve()).then(() => event.target.complete());
  }

  protected more(event: InfiniteScrollCustomEvent): void {
    void (this.feed()?.loadMore() ?? Promise.resolve()).then(() => event.target.complete());
  }

  protected statusLabel(status: TransactionStatus): string {
    return TRANSACTION_STATUS_LABELS[status];
  }

  protected statusColor(status: TransactionStatus): string {
    return STATUS_COLORS[status];
  }

  protected refusal(operation: Operation): string {
    return messageForCode(operation.refusalCode);
  }
}
