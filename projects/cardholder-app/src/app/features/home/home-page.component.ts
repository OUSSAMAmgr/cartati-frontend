import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthSession, MoneyPipe, toApiError } from '@cartati/shared';
import { CardResponse, CardsService } from '@cartati/shared/api/issuer';
import {
  IonBadge,
  IonButton,
  IonButtons,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardSubtitle,
  IonCardTitle,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonRefresher,
  IonRefresherContent,
  IonSpinner,
  IonText,
  IonTitle,
  IonToolbar,
  RefresherCustomEvent,
  ViewWillEnter,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { addCircleOutline, cardOutline, logOutOutline } from 'ionicons/icons';
import { formatRemaining, injectNow, remainingMs } from '../../core/countdown';
import { finalize, switchMap } from 'rxjs';
import { CardholderContext } from '../../core/cardholder-context';
import { LoginIdentity } from '../../core/login-identity';
import { BLOCK_REASON_LABELS, CARD_STATUS_LABELS, CARD_TYPE_LABELS, cardStatusColor } from '../cards/card-rules';
import { isVirtualUsable } from '../cards/virtual-card-rules';
import { AccountOverview, loadOverview } from './overview';

const ACCOUNT_TYPE_LABELS: Readonly<Record<string, string>> = { CURRENT: 'Compte courant', PREPAID: 'Compte prépayé' };

/**
 * Accueil : comptes (solde disponible, provisions en cours) et leurs cartes (PAN masqué, statut).
 * Relu à chaque arrivée sur l'écran (retour du détail d'une carte bloquée) et en tirant vers le bas.
 */
@Component({
  selector: 'ct-home-page',
  standalone: true,
  imports: [
    RouterLink, MoneyPipe, IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonIcon, IonContent, IonRefresher,
    IonRefresherContent, IonCard, IonCardHeader, IonCardTitle, IonCardSubtitle, IonCardContent, IonList, IonItem,
    IonLabel, IonBadge, IonSpinner, IonText,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-header>
      <ion-toolbar color="primary">
        <ion-title>Mes comptes</ion-title>
        <ion-buttons slot="end">
          <ion-button (click)="logout()" aria-label="Se déconnecter" data-testid="logout"><ion-icon slot="icon-only" name="log-out-outline" /></ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <ion-refresher slot="fixed" (ionRefresh)="refresh($event)"><ion-refresher-content /></ion-refresher>
      @if (context.cardholder(); as holder) {
        <p class="ion-padding-horizontal hello" data-testid="hello">Bonjour {{ holder.firstName }}</p>
      }
      @if (error()) {
        <ion-text color="danger"><p class="ion-padding" role="alert" data-testid="home-error">{{ error() }}</p></ion-text>
      }
      @if (loading() && overview().length === 0) {
        <div class="ion-text-center ion-padding"><ion-spinner /></div>
      }
      @for (entry of overview(); track entry.account.id) {
        <ion-card [attr.data-testid]="'account-' + entry.account.id">
          <ion-card-header>
            <ion-card-subtitle>{{ accountLabel(entry.account.type) }}</ion-card-subtitle>
            <ion-card-title class="ct-amount" data-testid="available">{{ entry.account.available | money: entry.account.currency }}</ion-card-title>
          </ion-card-header>
          <ion-card-content>
            <p>Solde disponible</p>
            @if (entry.account.held) {
              <p data-testid="held">Provisions en cours : <span class="ct-amount">{{ entry.account.held | money: entry.account.currency }}</span></p>
            }
            @if (entry.account.type === 'PREPAID' && entry.account.maxBalance) {
              <p>Plafond de solde ({{ entry.account.kycLevel }}) : {{ entry.account.maxBalance | money: entry.account.currency }}</p>
            }
          </ion-card-content>
          <ion-list lines="full">
            @for (card of entry.cards; track card.id) {
              <ion-item [routerLink]="['/tabs/home/cards', card.id]" detail [attr.data-testid]="'card-' + card.id">
                <ion-icon slot="start" name="card-outline" aria-hidden="true" />
                <ion-label>
                  <h2 class="ct-pan">{{ card.maskedPan }}</h2>
                  <p>{{ typeLabel(card.type) }}@if (card.blockReason) { · {{ reasonLabel(card.blockReason) }} }</p>
                  @if (isUsableVirtual(card)) {
                    <p data-testid="virtual-remaining">Valable encore {{ remaining(card) }}</p>
                  }
                </ion-label>
                <ion-badge slot="end" [color]="statusColor(card)" data-testid="card-status">{{ statusLabel(card.status) }}</ion-badge>
              </ion-item>
            } @empty {
              <ion-item><ion-label color="medium">Aucune carte sur ce compte</ion-label></ion-item>
            }
            @if (entry.account.type === 'CURRENT') {
              <ion-item button routerLink="/tabs/home/virtual-cards/new" data-testid="new-virtual-card">
                <ion-icon slot="start" name="add-circle-outline" color="primary" aria-hidden="true" />
                <ion-label color="primary">Créer une carte virtuelle</ion-label>
              </ion-item>
            }
          </ion-list>
        </ion-card>
      }
    </ion-content>
  `,
  styles: `
    .hello { font-size: 18px; margin-bottom: 0; }
  `,
})
export class HomePageComponent implements ViewWillEnter {
  protected readonly context = inject(CardholderContext);
  private readonly cardsApi = inject(CardsService);
  private readonly session = inject(AuthSession);
  private readonly identity = inject(LoginIdentity);

  protected readonly overview = signal<AccountOverview[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly statusColor = cardStatusColor;
  /** Validité restante des virtuelles, à la minute près sur cet écran */
  private readonly now = injectNow(30_000);

  constructor() {
    addIcons({ cardOutline, logOutOutline, addCircleOutline });
  }

  protected isUsableVirtual(card: CardResponse): boolean {
    return isVirtualUsable(card, this.now());
  }

  protected remaining(card: CardResponse): string {
    return formatRemaining(remainingMs(card.validUntil, this.now()));
  }

  ionViewWillEnter(): void {
    this.load();
  }

  protected refresh(event: RefresherCustomEvent): void {
    this.load(() => void event.target.complete());
  }

  protected logout(): void {
    this.identity.forget();
    this.session.logout().subscribe();
  }

  protected accountLabel(type: string | undefined): string {
    return ACCOUNT_TYPE_LABELS[type ?? ''] ?? 'Compte';
  }

  protected typeLabel(type: keyof typeof CARD_TYPE_LABELS | undefined): string {
    return type ? CARD_TYPE_LABELS[type] : '';
  }

  protected statusLabel(status: keyof typeof CARD_STATUS_LABELS | undefined): string {
    return status ? CARD_STATUS_LABELS[status] : '';
  }

  protected reasonLabel(reason: keyof typeof BLOCK_REASON_LABELS): string {
    return BLOCK_REASON_LABELS[reason];
  }

  private load(done?: () => void): void {
    this.loading.set(true);
    this.error.set(null);
    this.context
      .load(true)
      .pipe(
        switchMap(() => loadOverview(this.cardsApi, this.context.accounts())),
        finalize(() => {
          this.loading.set(false);
          done?.();
        }),
      )
      .subscribe({
        next: (overview) => this.overview.set(overview),
        error: (error: unknown) => this.error.set(toApiError(error).message),
      });
  }
}
