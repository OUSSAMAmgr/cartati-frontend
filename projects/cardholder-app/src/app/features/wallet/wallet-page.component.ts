import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MoneyPipe } from '@cartati/shared';
import { CardResponse } from '@cartati/shared/api/issuer';
import { TokenView } from '@cartati/shared/api/token';
import {
  ActionSheetButton,
  IonActionSheet,
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardSubtitle,
  IonCardTitle,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonNote,
  IonRefresher,
  IonRefresherContent,
  IonSpinner,
  IonText,
  IonTitle,
  IonToolbar,
  RefresherCustomEvent,
  ViewWillEnter,
} from '@ionic/angular/standalone';
import { QRCodeModule } from 'angularx-qrcode';
import { addIcons } from 'ionicons';
import { addCircleOutline, copyOutline, qrCodeOutline, trashOutline } from 'ionicons/icons';
import { NetworkStatus } from '../../core/network-status';
import { CARD_TYPE_LABELS } from '../cards/card-rules';
import { QrPaymentStore } from './qr-payment.store';
import { WalletStore } from './wallet.store';

/**
 * Portefeuille mobile : cartes de ce téléphone (tokens, jamais de PAN), paiement par QR (cryptogramme à usage
 * unique lié au montant, 60 s, compte à rebours), ajout d'une carte, retrait. Le terminal du commerçant scanne
 * le QR (ou colle son contenu, secours de démo).
 */
@Component({
  selector: 'ct-wallet-page',
  standalone: true,
  providers: [WalletStore, QrPaymentStore],
  imports: [
    ReactiveFormsModule, MoneyPipe, QRCodeModule, IonHeader, IonToolbar, IonTitle, IonContent, IonRefresher,
    IonRefresherContent, IonList, IonListHeader, IonItem, IonLabel, IonButton, IonIcon, IonNote, IonText, IonSpinner,
    IonCard, IonCardHeader, IonCardTitle, IonCardSubtitle, IonCardContent, IonInput, IonActionSheet,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-header>
      <ion-toolbar color="primary"><ion-title>Portefeuille</ion-title></ion-toolbar>
    </ion-header>
    <ion-content>
      <ion-refresher slot="fixed" (ionRefresh)="refresh($event)"><ion-refresher-content /></ion-refresher>
      @if (wallet.error()) {
        <ion-text color="danger"><p class="ion-padding-horizontal" role="alert" data-testid="wallet-error">{{ wallet.error() }}</p></ion-text>
      }
      @if (wallet.notice()) {
        <ion-text color="success"><p class="ion-padding-horizontal" role="status" data-testid="wallet-notice">{{ wallet.notice() }}</p></ion-text>
      }
      @if (wallet.loading() && wallet.tokens().length === 0) {
        <div class="ion-text-center ion-padding"><ion-spinner /></div>
      }

      @if (selected(); as token) {
        <ion-card data-testid="qr-card">
          <ion-card-header>
            <ion-card-subtitle>Payer avec</ion-card-subtitle>
            <ion-card-title class="ct-pan">{{ token.maskedPan }}</ion-card-title>
          </ion-card-header>
          <ion-card-content>
            @if (qr.qr(); as shown) {
              <div class="qr" data-testid="qr-code">
                <qrcode [qrdata]="shown.payload" [width]="260" errorCorrectionLevel="M" elementType="canvas" [margin]="2" />
              </div>
              <p class="amount ct-amount" data-testid="qr-amount">{{ shown.amount | money }}</p>
              <p class="ion-text-center">
                Valable encore <strong class="ct-amount" data-testid="qr-countdown">{{ qr.countdown() }}</strong> · paiement n° {{ shown.atc }}
              </p>
              <p class="ion-text-center"><ion-note>Présentez ce code au terminal du commerçant. Il ne sert qu'une fois.</ion-note></p>
              <details>
                <summary>Contenu du code (démo)</summary>
                <code class="payload" data-testid="qr-payload">{{ shown.payload }}</code>
                <ion-button size="small" fill="clear" (click)="copy(shown.payload)" data-testid="qr-copy">
                  <ion-icon slot="start" name="copy-outline" />{{ copied() ? 'Copié' : 'Copier' }}
                </ion-button>
              </details>
              <ion-button expand="block" fill="outline" (click)="qr.clear()" data-testid="qr-cancel">Annuler</ion-button>
            } @else {
              @if (qr.expired()) {
                <ion-text color="medium"><p data-testid="qr-expired">Code expiré : générez-en un nouveau.</p></ion-text>
              }
              <ion-item lines="full">
                <ion-input label="Montant à payer (MAD)" labelPlacement="stacked" inputmode="decimal" [formControl]="amount" data-testid="qr-amount-input" />
              </ion-item>
              @if (qr.error()) {
                <ion-text color="danger"><p role="alert" data-testid="qr-error">{{ qr.error() }}</p></ion-text>
              }
              <ion-button expand="block" [disabled]="qr.busy() || !online()" (click)="generate(token)" data-testid="qr-generate">
                <ion-icon slot="start" name="qr-code-outline" />Afficher le QR code
              </ion-button>
              <ion-button expand="block" fill="clear" (click)="selected.set(null)">Fermer</ion-button>
            }
          </ion-card-content>
        </ion-card>
      }

      <ion-list>
        <ion-list-header><ion-label>Cartes de ce téléphone</ion-label></ion-list-header>
        @for (token of wallet.tokens(); track token.token) {
          <ion-item [attr.data-testid]="'token-' + token.cardId">
            <ion-icon slot="start" name="qr-code-outline" aria-hidden="true" />
            <ion-label>
              <h2 class="ct-pan">{{ token.maskedPan }}</h2>
              <p>Token •••• {{ token.token.slice(-4) }}</p>
            </ion-label>
            <ion-button slot="end" (click)="pay(token)" [disabled]="!online()" data-testid="token-pay">Payer</ion-button>
            <ion-button slot="end" fill="clear" color="danger" (click)="removing.set(token)" aria-label="Retirer du portefeuille" data-testid="token-remove">
              <ion-icon slot="icon-only" name="trash-outline" />
            </ion-button>
          </ion-item>
        } @empty {
          <ion-item><ion-label color="medium">Aucune carte dans le portefeuille de ce téléphone</ion-label></ion-item>
        }
      </ion-list>

      @if (wallet.eligible().length > 0) {
        <ion-list>
          <ion-list-header><ion-label>Ajouter une carte</ion-label></ion-list-header>
          @for (card of wallet.eligible(); track card.id) {
            <ion-item [attr.data-testid]="'eligible-' + card.id">
              <ion-label>
                <h2 class="ct-pan">{{ card.maskedPan }}</h2>
                <p>{{ typeLabel(card) }}</p>
              </ion-label>
              <ion-button slot="end" fill="outline" [disabled]="wallet.busy() || !online()" (click)="wallet.add(card)" data-testid="wallet-add">
                <ion-icon slot="start" name="add-circle-outline" />Ajouter
              </ion-button>
            </ion-item>
          }
        </ion-list>
        <p class="ion-padding-horizontal"><ion-note>Le numéro de carte n'est jamais copié sur le téléphone : la banque y associe un numéro de substitution (token).</ion-note></p>
      }

      <ion-action-sheet
        [isOpen]="removing() !== null"
        header="Retirer cette carte du portefeuille ?"
        subHeader="Les QR codes de ce téléphone seront refusés. La carte elle-même reste active."
        [buttons]="removeButtons"
        (didDismiss)="removing.set(null)"
      />
    </ion-content>
  `,
  styles: `
    .qr { display: flex; justify-content: center; background: #fff; border-radius: 12px; padding: 8px; }
    .amount { font-size: 24px; text-align: center; margin: 12px 0 4px; color: var(--ion-color-dark); }
    details { margin: 8px 0; }
    .payload { display: block; word-break: break-all; font-size: 11px; padding: 8px; background: var(--ion-color-light); border-radius: 8px; }
  `,
})
export class WalletPageComponent implements ViewWillEnter {
  protected readonly wallet = inject(WalletStore);
  protected readonly qr = inject(QrPaymentStore);
  protected readonly online = inject(NetworkStatus).online;

  protected readonly selected = signal<TokenView | null>(null);
  protected readonly removing = signal<TokenView | null>(null);
  protected readonly copied = signal(false);
  protected readonly amount = new FormControl('', { nonNullable: true });

  protected readonly removeButtons: ActionSheetButton[] = [
    { text: 'Retirer', role: 'destructive', handler: () => this.remove() },
    { text: 'Annuler', role: 'cancel' },
  ];

  constructor() {
    addIcons({ qrCodeOutline, addCircleOutline, trashOutline, copyOutline });
  }

  ionViewWillEnter(): void {
    this.wallet.load();
  }

  protected refresh(event: RefresherCustomEvent): void {
    this.wallet.load(() => void event.target.complete());
  }

  protected pay(token: TokenView): void {
    this.qr.clear();
    this.amount.reset();
    this.selected.set(token);
  }

  protected generate(token: TokenView): void {
    this.copied.set(false);
    this.qr.generate(token.token, this.amount.value);
  }

  protected copy(payload: string): void {
    void navigator.clipboard?.writeText(payload).then(
      () => this.copied.set(true),
      () => undefined,
    );
  }

  protected typeLabel(card: CardResponse): string {
    return card.type ? CARD_TYPE_LABELS[card.type] : '';
  }

  private remove(): void {
    const token = this.removing();
    if (token) {
      if (this.selected()?.token === token.token) {
        this.qr.clear();
        this.selected.set(null);
      }
      this.wallet.remove(token);
    }
  }
}
