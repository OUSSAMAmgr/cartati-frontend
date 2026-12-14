import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { toApiError, withoutRetry } from '@cartati/shared';
import { Notification, NotificationsService } from '@cartati/shared/api/issuer';
import {
  IonBadge,
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
  IonNote,
  IonRefresher,
  IonRefresherContent,
  IonText,
  IonTitle,
  IonToolbar,
  RefresherCustomEvent,
  ViewDidLeave,
  ViewWillEnter,
} from '@ionic/angular/standalone';
import { EMPTY, Observable, Subscription, catchError, exhaustMap, tap, timer } from 'rxjs';
import { INBOX_PAGE_SIZE, INBOX_POLL_MS, NOTIFICATION_TYPE_LABELS, isOtpStale, otpCodeOf } from './inbox';

/**
 * Boîte « SMS » simulée : l'émetteur y dépose l'OTP 3D Secure et les alertes (événement Kafka puis
 * endpoint de notifications). Relue toutes les 5 s tant que l'onglet est affiché. L'OTP n'est montré
 * qu'ici : jamais journalisé, jamais conservé par l'app.
 */
@Component({
  selector: 'ct-inbox-page',
  standalone: true,
  imports: [
    DatePipe, IonHeader, IonToolbar, IonTitle, IonContent, IonRefresher, IonRefresherContent, IonList, IonItem,
    IonLabel, IonBadge, IonNote, IonText,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-header><ion-toolbar color="primary"><ion-title>SMS de ma banque</ion-title></ion-toolbar></ion-header>
    <ion-content>
      <ion-refresher slot="fixed" (ionRefresh)="refresh($event)"><ion-refresher-content /></ion-refresher>
      @if (error()) {
        <ion-text color="danger"><p class="ion-padding" role="alert">{{ error() }}</p></ion-text>
      }
      <ion-list lines="full" data-testid="inbox">
        @for (sms of messages(); track sms.id) {
          <ion-item [class.stale]="stale(sms)" [attr.data-testid]="'sms-' + sms.id">
            <ion-label class="ion-text-wrap">
              <p><ion-badge [color]="sms.type === 'OTP' ? 'primary' : 'medium'">{{ typeLabel(sms) }}</ion-badge>
                · {{ sms.sentAt | date: 'dd/MM HH:mm:ss' }}</p>
              @if (otp(sms); as code) {
                <p class="otp ct-amount" data-testid="otp-code">{{ code }}</p>
              }
              <p class="message">{{ sms.message }}</p>
            </ion-label>
          </ion-item>
        } @empty {
          @if (loaded()) {
            <ion-item><ion-note>Aucun message.</ion-note></ion-item>
          }
        }
      </ion-list>
    </ion-content>
  `,
  styles: `
    .otp { font-size: 28px; font-weight: 600; letter-spacing: 0.2em; color: var(--ion-color-primary); margin: 6px 0; }
    .message { color: var(--ion-color-dark); }
    .stale { opacity: 0.55; }
  `,
})
export class InboxPageComponent implements ViewWillEnter, ViewDidLeave {
  private readonly api = inject(NotificationsService);

  protected readonly messages = signal<readonly Notification[]>([]);
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | null>(null);
  private polling: Subscription | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  ionViewWillEnter(): void {
    this.stop();
    // exhaustMap : jamais deux lectures en parallèle si le serveur est lent
    this.polling = timer(0, INBOX_POLL_MS)
      .pipe(exhaustMap(() => this.fetch()))
      .subscribe();
  }

  ionViewDidLeave(): void {
    this.stop();
  }

  protected refresh(event: RefresherCustomEvent): void {
    this.fetch().subscribe({ complete: () => void event.target.complete() });
  }

  protected otp(sms: Notification): string | null {
    return otpCodeOf(sms);
  }

  protected stale(sms: Notification): boolean {
    return isOtpStale(sms);
  }

  protected typeLabel(sms: Notification): string {
    return NOTIFICATION_TYPE_LABELS[sms.type];
  }

  /** Une lecture de la boîte ; une erreur est affichée sans interrompre la relecture périodique. */
  private fetch(): Observable<unknown> {
    // Relecture périodique : pas de retry automatique en plus (la prochaine lecture arrive dans 5 s)
    return this.api.listNotifications({ page: 0, size: INBOX_PAGE_SIZE }, 'body', false, { context: withoutRetry() }).pipe(
      tap((page) => {
        this.messages.set(page.content);
        this.loaded.set(true);
        this.error.set(null);
      }),
      catchError((error: unknown) => {
        this.error.set(toApiError(error).message);
        return EMPTY;
      }),
    );
  }

  private stop(): void {
    this.polling?.unsubscribe();
    this.polling = null;
  }
}
