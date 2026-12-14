import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthSession, safeReturnUrl, toApiError } from '@cartati/shared';
import { IonButton, IonContent, IonHeader, IonInput, IonItem, IonList, IonNote, IonText, IonTitle, IonToolbar } from '@ionic/angular/standalone';
import { CardholderContext } from '../../core/cardholder-context';
import { LoginIdentity } from '../../core/login-identity';

export const HOME_PATH = '/tabs/home';

/**
 * Connexion du porteur (téléphone + mot de passe). Mot de passe provisoire → changement obligatoire.
 * Après 5 échecs le compte est bloqué par user-service (ACCOUNT_BLOCKED, message traduit).
 */
@Component({
  selector: 'ct-login-page',
  standalone: true,
  imports: [ReactiveFormsModule, IonHeader, IonToolbar, IonTitle, IonContent, IonList, IonItem, IonInput, IonButton, IonText, IonNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-header><ion-toolbar color="primary"><ion-title>CARTATI · Ma banque</ion-title></ion-toolbar></ion-header>
    <ion-content class="ion-padding">
      <h1>Connexion</h1>
      @if (changed()) {
        <ion-note color="success" data-testid="password-changed">Mot de passe changé : connectez-vous avec le nouveau.</ion-note>
      }
      <form [formGroup]="form" (ngSubmit)="submit()" data-testid="login-form">
        <ion-list lines="full">
          <ion-item>
            <ion-input label="Téléphone" labelPlacement="stacked" formControlName="phoneNumber" type="tel" inputmode="tel"
              autocomplete="username" data-testid="login-phone" />
          </ion-item>
          <ion-item>
            <ion-input label="Mot de passe" labelPlacement="stacked" formControlName="password" type="password"
              autocomplete="current-password" data-testid="login-password" />
          </ion-item>
        </ion-list>
        @if (error()) {
          <ion-text color="danger"><p role="alert" data-testid="login-error">{{ error() }}</p></ion-text>
        }
        <ion-button expand="block" type="submit" [disabled]="busy()" data-testid="login-submit">Se connecter</ion-button>
      </form>
    </ion-content>
  `,
})
export class LoginPageComponent {
  private readonly session = inject(AuthSession);
  private readonly identity = inject(LoginIdentity);
  private readonly context = inject(CardholderContext);
  private readonly router = inject(Router);

  /** Paramètres de l'URL (withComponentInputBinding) */
  readonly returnUrl = input<string>();
  readonly changed = input<string>();

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly form = new FormGroup({
    phoneNumber: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    password: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });

  protected submit(): void {
    if (this.form.invalid || this.busy()) {
      this.form.markAllAsTouched();
      return;
    }
    const phoneNumber = this.form.controls.phoneNumber.value.trim();
    this.busy.set(true);
    this.error.set(null);
    this.session.login(phoneNumber, this.form.controls.password.value).subscribe({
      next: (user) => {
        this.busy.set(false);
        this.form.controls.password.reset();
        this.identity.remember(phoneNumber);
        const target = user.passwordChangeRequired ? '/change-password' : safeReturnUrl(this.returnUrl(), HOME_PATH);
        void this.router.navigateByUrl(target, { replaceUrl: true });
        // Soldes lus dès l'arrivée sur l'accueil (l'écran attend ce chargement)
        if (!user.passwordChangeRequired) {
          this.context.load(true).subscribe({ error: () => undefined });
        }
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.form.controls.password.reset();
        this.error.set(toApiError(error).message);
      },
    });
  }
}
