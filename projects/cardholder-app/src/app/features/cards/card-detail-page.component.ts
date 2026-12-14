import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MoneyPipe, centsToDecimalString } from '@cartati/shared';
import { BlockCardRequestReasonEnum, CardResponse } from '@cartati/shared/api/issuer';
import {
  ActionSheetButton,
  AlertButton,
  AlertInput,
  IonActionSheet,
  IonAlert,
  IonBackButton,
  IonBadge,
  IonButton,
  IonButtons,
  IonCard,
  IonCardContent,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonList,
  IonListHeader,
  IonLabel,
  IonNote,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  IonText,
  IonTitle,
  IonToolbar,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { closeCircleOutline, eyeOffOutline, eyeOutline, lockClosedOutline, lockOpenOutline, walletOutline, warningOutline } from 'ionicons/icons';
import { formatRemaining, injectNow, remainingMs } from '../../core/countdown';
import { NetworkStatus } from '../../core/network-status';
import { CardDetailStore, REVEAL_DISPLAY_MS } from './card-detail.store';
import { BLOCK_REASON_LABELS, CARD_STATUS_LABELS, CARD_TYPE_LABELS, cardStatusColor } from './card-rules';
import { formatExpiry, groupPan } from './pan-format';
import { KYC_LABELS, kycRoom } from './prepaid-rules';
import { VIRTUAL_USAGE_LABELS, isVirtualExpired } from './virtual-card-rules';

/**
 * Détail d'une carte : PAN masqué, statut, blocage temporaire et déblocage, opposition (perte, vol),
 * plafonds jour/mois, PAN complet après ré-authentification. Virtuelle : usage, montant maximum, compte à
 * rebours de validité, révocation. Prépayée : solde, niveau KYC et plafond, recharge depuis un compte courant,
 * clôture avec remboursement du solde. Hors ligne : aucune action n'est envoyée.
 */
@Component({
  selector: 'ct-card-detail-page',
  standalone: true,
  providers: [CardDetailStore],
  imports: [
    ReactiveFormsModule, MoneyPipe, DatePipe, IonHeader, IonToolbar, IonButtons, IonBackButton, IonTitle, IonContent, IonCard,
    IonCardContent, IonBadge, IonList, IonListHeader, IonItem, IonLabel, IonInput, IonButton, IonIcon, IonNote, IonText,
    IonSpinner, IonActionSheet, IonAlert, IonSelect, IonSelectOption,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-header>
      <ion-toolbar color="primary">
        <ion-buttons slot="start"><ion-back-button defaultHref="/tabs/home" text="" /></ion-buttons>
        <ion-title>Ma carte</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      @if (store.loading() && !store.card()) {
        <div class="ion-text-center"><ion-spinner /></div>
      }
      @if (store.card(); as card) {
        <ion-card class="visual" [class.blocked]="card.status !== 'ACTIVE'" data-testid="card-visual">
          <ion-card-content>
            <div class="top">
              <span>{{ typeLabel(card) }}</span>
              <ion-badge [color]="statusColor(card)" data-testid="card-status">{{ statusLabel(card) }}</ion-badge>
            </div>
            @if (store.revealed(); as revealed) {
              <p class="ct-pan number" data-testid="full-pan">{{ group(revealed.pan) }}</p>
            } @else {
              <p class="ct-pan number" data-testid="masked-pan">{{ card.maskedPan }}</p>
            }
            <div class="bottom">
              @if (card.type === 'VIRTUAL' && card.validUntil) {
                <span>Valable jusqu'à {{ card.validUntil | date: 'dd/MM HH:mm' }}</span>
              } @else {
                <span>Expire fin {{ expiry(card) }}</span>
              }
              @if (card.blockReason) {
                <span data-testid="block-reason">{{ reasonLabel(card) }}</span>
              }
            </div>
          </ion-card-content>
        </ion-card>

        @if (store.error()) {
          <ion-text color="danger"><p role="alert" data-testid="card-error">{{ store.error() }}</p></ion-text>
        }
        @if (store.notice()) {
          <ion-text color="success"><p role="status" data-testid="card-notice">{{ store.notice() }}</p></ion-text>
        }

        @if (card.type === 'VIRTUAL') {
          <ion-list lines="full" data-testid="virtual-info">
            <ion-list-header><ion-label>Carte virtuelle</ion-label></ion-list-header>
            <ion-item>
              <ion-label>Usage</ion-label>
              <ion-note slot="end" data-testid="virtual-usage">{{ usageLabel(card) }}</ion-note>
            </ion-item>
            <ion-item>
              <ion-label>Montant maximum</ion-label>
              <ion-note slot="end" class="ct-amount" data-testid="virtual-max">{{ card.maxAmount | money }}</ion-note>
            </ion-item>
            <ion-item>
              <ion-label>Commerçant</ion-label>
              <ion-note slot="end">{{ card.allowedMerchantId ?? 'Tous' }}</ion-note>
            </ion-item>
            @if (card.status === 'ACTIVE' || card.status === 'BLOCKED') {
              <ion-item>
                <ion-label>Valable encore</ion-label>
                <ion-note slot="end" class="ct-amount" [color]="validityLeft() < 600_000 ? 'danger' : 'medium'" data-testid="virtual-countdown">
                  {{ validityLabel() }}
                </ion-note>
              </ion-item>
            }
          </ion-list>
        }

        @if (card.type === 'PREPAID' && store.account(); as account) {
          <ion-list lines="full" data-testid="prepaid-info">
            <ion-list-header><ion-label>Carte prépayée</ion-label></ion-list-header>
            <ion-item>
              <ion-label>Solde disponible</ion-label>
              <ion-note slot="end" class="ct-amount" data-testid="prepaid-available">{{ account.available | money: account.currency }}</ion-note>
            </ion-item>
            @if (account.held) {
              <ion-item>
                <ion-label>Provisions en cours</ion-label>
                <ion-note slot="end" class="ct-amount">{{ account.held | money: account.currency }}</ion-note>
              </ion-item>
            }
            <ion-item>
              <ion-label>Niveau KYC {{ kycLabel(account.kycLevel) }}</ion-label>
              <ion-note slot="end" class="ct-amount" data-testid="prepaid-ceiling">plafond {{ account.maxBalance | money: account.currency }}</ion-note>
            </ion-item>
          </ion-list>
          @if (store.actions().canTopUp) {
            <form [formGroup]="topup" (ngSubmit)="topUp()" data-testid="topup-form">
              <ion-list lines="full">
                <ion-item>
                  <ion-input label="Montant à recharger (MAD)" labelPlacement="stacked" inputmode="decimal" formControlName="amount" data-testid="topup-amount" />
                </ion-item>
                <ion-item>
                  <ion-select label="Depuis le compte" labelPlacement="stacked" interface="popover" [formControl]="sourceAccount" data-testid="topup-source">
                    @for (current of store.currentAccounts(); track current.id) {
                      <ion-select-option [value]="current.id">Compte courant · {{ current.available | money: current.currency }}</ion-select-option>
                    }
                  </ion-select>
                </ion-item>
              </ion-list>
              <ion-note class="hint" data-testid="topup-room">Rechargeable encore : {{ room(account) | money: account.currency }}</ion-note>
              <ion-button expand="block" type="submit" [disabled]="store.busy() || !online()" data-testid="topup-submit">
                <ion-icon slot="start" name="wallet-outline" />Recharger
              </ion-button>
            </form>
          }
        }

        <ion-list lines="none">
          <ion-list-header><ion-label>Numéro complet</ion-label></ion-list-header>
          @if (store.revealed()) {
            <ion-item>
              <ion-note>Masqué automatiquement dans {{ revealSeconds }} s. Ne le communiquez jamais.</ion-note>
              <ion-button slot="end" fill="clear" (click)="store.hidePan()" data-testid="hide-pan">
                <ion-icon slot="start" name="eye-off-outline" />Masquer
              </ion-button>
            </ion-item>
          } @else {
            <ion-item>
              <ion-button fill="outline" [disabled]="store.busy() || !online()" (click)="revealOpen.set(true)" data-testid="reveal-pan">
                <ion-icon slot="start" name="eye-outline" />Afficher le numéro
              </ion-button>
            </ion-item>
          }
        </ion-list>

        <ion-list lines="none">
          <ion-list-header><ion-label>{{ card.type === 'VIRTUAL' ? 'Blocage' : 'Opposition' }}</ion-label></ion-list-header>
          <ion-item>
            <div class="actions">
              @if (store.actions().canBlock) {
                <ion-button color="warning" [disabled]="store.busy() || !online()" (click)="blockOpen.set(true)" data-testid="block-card">
                  <ion-icon slot="start" name="lock-closed-outline" />Bloquer temporairement
                </ion-button>
              }
              @if (store.actions().canUnblock) {
                <ion-button color="success" [disabled]="store.busy() || !online()" (click)="store.unblock()" data-testid="unblock-card">
                  <ion-icon slot="start" name="lock-open-outline" />Débloquer
                </ion-button>
              }
              @if (store.actions().canOppose) {
                <ion-button color="danger" fill="outline" [disabled]="store.busy() || !online()" (click)="opposeOpen.set(true)" data-testid="oppose-card">
                  <ion-icon slot="start" name="warning-outline" />Perte ou vol
                </ion-button>
              }
            </div>
          </ion-item>
          @if (store.actions().canClose) {
            <ion-item>
              <ion-button color="danger" fill="outline" [disabled]="store.busy() || !online()" (click)="closeOpen.set(true)" data-testid="close-card">
                <ion-icon slot="start" name="close-circle-outline" />{{ card.type === 'VIRTUAL' ? 'Révoquer la carte' : 'Clôturer la carte' }}
              </ion-button>
            </ion-item>
          }
          @if (card.status === 'BLOCKED' && !store.actions().canUnblock) {
            <ion-item><ion-note>Opposition définitive : contactez votre banque pour une nouvelle carte.</ion-note></ion-item>
          }
        </ion-list>

        @if (store.actions().canChangeLimits) {
          <form [formGroup]="limits" (ngSubmit)="saveLimits()" data-testid="limits-form">
            <ion-list lines="full">
              <ion-list-header><ion-label>Plafonds</ion-label></ion-list-header>
              <ion-item>
                <ion-input label="Par jour (MAD)" labelPlacement="stacked" inputmode="decimal" formControlName="daily" data-testid="daily-limit" />
                <ion-note slot="end" class="ct-amount">{{ card.dailyLimit | money }}</ion-note>
              </ion-item>
              <ion-item>
                <ion-input label="Par mois (MAD)" labelPlacement="stacked" inputmode="decimal" formControlName="monthly" data-testid="monthly-limit" />
                <ion-note slot="end" class="ct-amount">{{ card.monthlyLimit | money }}</ion-note>
              </ion-item>
            </ion-list>
            <ion-note class="hint">Dans la limite des maximums fixés par la banque.</ion-note>
            <ion-button expand="block" type="submit" [disabled]="store.busy() || !online()" data-testid="save-limits">Enregistrer les plafonds</ion-button>
          </form>
        }
      }

      <ion-action-sheet
        [isOpen]="blockOpen()"
        header="Bloquer temporairement la carte ?"
        subHeader="Les paiements seront refusés jusqu'au déblocage."
        [buttons]="blockButtons"
        (didDismiss)="blockOpen.set(false)"
      />
      <ion-action-sheet
        [isOpen]="opposeOpen()"
        header="Faire opposition"
        subHeader="Définitif : la carte ne pourra plus être débloquée."
        [buttons]="opposeButtons"
        (didDismiss)="opposeOpen.set(false)"
      />
      <ion-alert
        [isOpen]="closeOpen()"
        [header]="closeHeader()"
        [message]="closeMessage()"
        [buttons]="closeButtons"
        (didDismiss)="closeOpen.set(false)"
      />
      <ion-alert
        [isOpen]="revealOpen()"
        header="Confirmez votre identité"
        message="Saisissez votre mot de passe pour afficher le numéro complet."
        [inputs]="revealInputs"
        [buttons]="revealButtons"
        (didDismiss)="revealOpen.set(false)"
      />
    </ion-content>
  `,
  styles: `
    .visual { background: linear-gradient(135deg, #1a4fa0, #0d2a57); color: #fff; border-radius: 16px; margin: 0 0 16px; }
    .visual.blocked { filter: grayscale(0.7); }
    .top, .bottom { display: flex; justify-content: space-between; align-items: center; font-size: 14px; }
    .number { font-size: 20px; margin: 24px 0; color: #fff; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; padding: 4px 0; }
    .hint { display: block; margin: 8px 16px; }
  `,
})
export class CardDetailPageComponent {
  protected readonly store = inject(CardDetailStore);
  protected readonly online = inject(NetworkStatus).online;

  /** Paramètre de route (withComponentInputBinding) */
  readonly cardId = input.required<string>();

  protected readonly revealSeconds = REVEAL_DISPLAY_MS / 1000;
  protected readonly blockOpen = signal(false);
  protected readonly opposeOpen = signal(false);
  protected readonly revealOpen = signal(false);
  protected readonly closeOpen = signal(false);

  /** Horloge du compte à rebours de validité (carte virtuelle) */
  private readonly now = injectNow();
  protected readonly validityLeft = computed(() => remainingMs(this.store.card()?.validUntil, this.now()));
  protected readonly validityLabel = computed(() => formatRemaining(this.validityLeft()));

  protected readonly topup = new FormGroup({ amount: new FormControl('', { nonNullable: true }) });
  /** Compte courant : source d'une recharge, destination du solde à la clôture d'une prépayée */
  protected readonly sourceAccount = new FormControl('', { nonNullable: true });

  protected readonly closeHeader = computed(() => (this.store.card()?.type === 'VIRTUAL' ? 'Révoquer la carte virtuelle ?' : 'Clôturer la carte prépayée ?'));
  protected readonly closeMessage = computed(() =>
    this.store.card()?.type === 'VIRTUAL'
      ? 'Elle ne pourra plus payer. Les paiements déjà autorisés restent dus.'
      : 'Définitif. Le solde restant est viré sur votre compte courant.',
  );
  protected readonly closeButtons: AlertButton[] = [
    { text: 'Annuler', role: 'cancel' },
    { text: 'Confirmer', role: 'destructive', handler: () => this.store.close(this.refundAccountId()) },
  ];

  protected readonly limits = new FormGroup({
    daily: new FormControl('', { nonNullable: true }),
    monthly: new FormControl('', { nonNullable: true }),
  });

  protected readonly blockButtons: ActionSheetButton[] = [
    { text: 'Bloquer', role: 'destructive', handler: () => this.store.block(BlockCardRequestReasonEnum.TEMPORARY) },
    { text: 'Annuler', role: 'cancel' },
  ];

  protected readonly opposeButtons: ActionSheetButton[] = [
    { text: 'Carte perdue', role: 'destructive', handler: () => this.store.block(BlockCardRequestReasonEnum.LOST) },
    { text: 'Carte volée', role: 'destructive', handler: () => this.store.block(BlockCardRequestReasonEnum.STOLEN) },
    { text: 'Annuler', role: 'cancel' },
  ];

  protected readonly revealInputs: AlertInput[] = [
    { name: 'password', type: 'password', placeholder: 'Mot de passe', attributes: { autocomplete: 'current-password' } },
  ];

  protected readonly revealButtons: AlertButton[] = [
    { text: 'Annuler', role: 'cancel' },
    {
      text: 'Afficher',
      handler: (values: { password?: string }) => {
        if (values.password) {
          this.store.revealPan(values.password);
        }
      },
    },
  ];

  constructor() {
    addIcons({ eyeOutline, eyeOffOutline, lockClosedOutline, lockOpenOutline, warningOutline, walletOutline, closeCircleOutline });
    effect(() => {
      const id = this.cardId();
      untracked(() => this.store.load(id));
    });
    // Formulaire des plafonds prérempli avec les valeurs de la carte (en dirhams, sans float)
    effect(() => {
      const card = this.store.card();
      if (card) {
        untracked(() => this.fillLimits(card));
      }
    });
    // Compte courant proposé par défaut : le premier (le plus ancien)
    effect(() => {
      const first = this.store.currentAccounts()[0]?.id;
      if (first && !untracked(() => this.sourceAccount.value)) {
        untracked(() => this.sourceAccount.setValue(first));
      }
    });
  }

  protected topUp(): void {
    if (this.store.topUp(this.topup.getRawValue().amount, this.sourceAccount.value)) {
      this.topup.reset();
    }
  }

  protected usageLabel(card: CardResponse): string {
    return card.virtualUsage ? VIRTUAL_USAGE_LABELS[card.virtualUsage] : '';
  }

  protected kycLabel(level: keyof typeof KYC_LABELS | undefined): string {
    return level ? KYC_LABELS[level] : '';
  }

  protected room(account: Parameters<typeof kycRoom>[0]): number {
    return kycRoom(account) ?? 0;
  }

  private refundAccountId(): string | undefined {
    return this.store.card()?.type === 'PREPAID' && this.sourceAccount.value ? this.sourceAccount.value : undefined;
  }

  protected saveLimits(): void {
    const { daily, monthly } = this.limits.getRawValue();
    this.store.changeLimits(daily, monthly);
  }

  protected typeLabel(card: CardResponse): string {
    return card.type ? CARD_TYPE_LABELS[card.type] : '';
  }

  protected statusLabel(card: CardResponse): string {
    if (card.status === 'ACTIVE' && isVirtualExpired(card, this.now())) {
      return 'Expirée';
    }
    return card.status ? CARD_STATUS_LABELS[card.status] : '';
  }

  protected statusColor(card: CardResponse): string {
    return card.status === 'ACTIVE' && isVirtualExpired(card, this.now()) ? 'medium' : cardStatusColor(card);
  }

  protected reasonLabel(card: CardResponse): string {
    return card.blockReason ? BLOCK_REASON_LABELS[card.blockReason] : '';
  }

  protected expiry(card: CardResponse): string {
    return formatExpiry(card.expiryMonth, card.expiryYear);
  }

  protected group(pan: string): string {
    return groupPan(pan);
  }

  private fillLimits(card: CardResponse): void {
    this.limits.setValue({
      daily: card.dailyLimit === undefined ? '' : centsToDecimalString(card.dailyLimit),
      monthly: card.monthlyLimit === undefined ? '' : centsToDecimalString(card.monthlyLimit),
    });
  }
}
