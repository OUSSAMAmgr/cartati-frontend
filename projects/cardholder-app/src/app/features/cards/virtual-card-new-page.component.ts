import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { MoneyPipe } from '@cartati/shared';
import { IssueVirtualCardRequestUsageEnum } from '@cartati/shared/api/issuer';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonCard,
  IonCardContent,
  IonContent,
  IonHeader,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonNote,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  IonText,
  IonTitle,
  IonToolbar,
} from '@ionic/angular/standalone';
import { CardholderContext } from '../../core/cardholder-context';
import { NetworkStatus } from '../../core/network-status';
import { formatExpiry, groupPan } from './pan-format';
import { VirtualCardCreationStore } from './virtual-card-creation.store';
import { DEFAULT_VALIDITY_MINUTES, VALIDITY_CHOICES } from './virtual-card-rules';

/**
 * Nouvelle carte virtuelle : compte courant de financement, montant maximum cumulé, usage unique ou durée
 * limitée, commerçant unique facultatif. Le PAN et le CVV sont affichés une seule fois.
 */
@Component({
  selector: 'ct-virtual-card-new-page',
  standalone: true,
  providers: [VirtualCardCreationStore],
  imports: [
    ReactiveFormsModule, MoneyPipe, DatePipe, IonHeader, IonToolbar, IonButtons, IonBackButton, IonTitle, IonContent,
    IonList, IonItem, IonLabel, IonInput, IonSelect, IonSelectOption, IonSegment, IonSegmentButton, IonButton, IonNote,
    IonText, IonCard, IonCardContent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-header>
      <ion-toolbar color="primary">
        <ion-buttons slot="start"><ion-back-button defaultHref="/tabs/home" text="" /></ion-buttons>
        <ion-title>Carte virtuelle</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      @if (store.issued(); as issued) {
        <ion-card class="visual" data-testid="issued-virtual">
          <ion-card-content>
            <div class="top"><span>Carte virtuelle</span><span>{{ issued.card?.maxAmount | money }} max</span></div>
            <p class="ct-pan number" data-testid="issued-pan">{{ group(issued.pan ?? '') }}</p>
            <div class="bottom">
              <span>Exp. {{ expiry(issued.card?.expiryMonth, issued.card?.expiryYear) }}</span>
              <span>CVV <strong class="ct-pan" data-testid="issued-cvv">{{ issued.cvv }}</strong></span>
            </div>
          </ion-card-content>
        </ion-card>
        <ion-text color="warning">
          <p role="status">
            Notez ces informations maintenant : le CVV ne sera plus jamais affiché. Carte valable jusqu'au
            {{ issued.card?.validUntil | date: 'dd/MM HH:mm' }}.
          </p>
        </ion-text>
        <ion-button expand="block" (click)="done()" data-testid="issued-done">J'ai noté ces informations</ion-button>
      } @else {
        <form [formGroup]="form" (ngSubmit)="create()" data-testid="virtual-form">
          <ion-list lines="full">
            <ion-item>
              <ion-select label="Compte de financement" labelPlacement="stacked" interface="popover" formControlName="fundingAccountId" data-testid="virtual-account">
                @for (account of accounts(); track account.id) {
                  <ion-select-option [value]="account.id">Compte courant · {{ account.available | money: account.currency }}</ion-select-option>
                }
              </ion-select>
            </ion-item>
            <ion-item>
              <ion-input label="Montant maximum (MAD)" labelPlacement="stacked" inputmode="decimal" formControlName="maxAmount" data-testid="virtual-max-amount" />
            </ion-item>
            <ion-item lines="none"><ion-label>Usage</ion-label></ion-item>
            <ion-segment formControlName="usage" data-testid="virtual-usage-choice">
              <ion-segment-button [value]="usage.SINGLE_USE" data-testid="usage-single"><ion-label>Un seul paiement</ion-label></ion-segment-button>
              <ion-segment-button [value]="usage.DURATION" data-testid="usage-duration"><ion-label>Plusieurs paiements</ion-label></ion-segment-button>
            </ion-segment>
            <ion-item>
              <ion-select label="Valable pendant" labelPlacement="stacked" interface="popover" formControlName="validityMinutes" data-testid="virtual-validity">
                @for (choice of validityChoices; track choice.minutes) {
                  <ion-select-option [value]="choice.minutes">{{ choice.label }}</ion-select-option>
                }
              </ion-select>
            </ion-item>
            <ion-item>
              <ion-input
                label="Commerçant unique (facultatif)"
                labelPlacement="stacked"
                placeholder="M-AB12CD34EF"
                formControlName="merchantId"
                data-testid="virtual-merchant"
              />
            </ion-item>
          </ion-list>
          <ion-note class="hint">
            Les paiements sont débités sur le compte choisi, dans la limite du montant maximum (fixé par la banque à
            5 000 MAD au plus). La carte est refusée après sa date de fin.
          </ion-note>
          @if (store.error()) {
            <ion-text color="danger"><p role="alert" data-testid="virtual-error">{{ store.error() }}</p></ion-text>
          }
          <ion-button expand="block" type="submit" [disabled]="store.busy() || !online()" data-testid="virtual-submit">Créer la carte</ion-button>
        </form>
      }
    </ion-content>
  `,
  styles: `
    .visual { background: linear-gradient(135deg, #5b2a86, #2d1247); color: #fff; border-radius: 16px; margin: 0 0 16px; }
    .top, .bottom { display: flex; justify-content: space-between; align-items: center; font-size: 14px; }
    .number { font-size: 20px; margin: 24px 0; color: #fff; }
    .hint { display: block; margin: 8px 16px 16px; }
    ion-segment { margin: 0 16px 8px; width: auto; }
  `,
})
export class VirtualCardNewPageComponent {
  protected readonly store = inject(VirtualCardCreationStore);
  protected readonly online = inject(NetworkStatus).online;
  private readonly context = inject(CardholderContext);
  private readonly router = inject(Router);

  protected readonly usage = IssueVirtualCardRequestUsageEnum;
  protected readonly validityChoices = VALIDITY_CHOICES;
  /** Une virtuelle est financée par un compte courant ouvert */
  protected readonly accounts = computed(() => this.context.accounts().filter((account) => account.type === 'CURRENT'));

  protected readonly form = new FormGroup({
    fundingAccountId: new FormControl('', { nonNullable: true }),
    maxAmount: new FormControl('', { nonNullable: true }),
    usage: new FormControl<IssueVirtualCardRequestUsageEnum>(IssueVirtualCardRequestUsageEnum.SINGLE_USE, { nonNullable: true }),
    validityMinutes: new FormControl(DEFAULT_VALIDITY_MINUTES, { nonNullable: true }),
    merchantId: new FormControl('', { nonNullable: true }),
  });

  constructor() {
    this.context.load().subscribe({ error: () => undefined });
    effect(() => {
      const first = this.accounts()[0]?.id;
      const control = this.form.controls.fundingAccountId;
      if (first && !untracked(() => control.value)) {
        untracked(() => control.setValue(first));
      }
    });
  }

  protected create(): void {
    this.store.create(this.form.getRawValue());
  }

  /** PAN et CVV effacés, puis détail de la nouvelle carte (le retour ramène à l'accueil, pas au formulaire) */
  protected done(): void {
    const id = this.store.forget();
    void this.router.navigate(id ? ['/tabs/home/cards', id] : ['/tabs/home'], { replaceUrl: true });
  }

  protected group(pan: string): string {
    return groupPan(pan);
  }

  protected expiry(month: number | undefined, year: number | undefined): string {
    return formatExpiry(month, year);
  }
}
