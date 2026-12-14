import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthSession, NEW_PASSWORD_PATTERN, toApiError, withoutRetry } from '@cartati/shared';
import { AuthService } from '@cartati/shared/api/user';
import { IonButton, IonContent, IonHeader, IonInput, IonItem, IonList, IonNote, IonText, IonTitle, IonToolbar } from '@ionic/angular/standalone';
import { switchMap } from 'rxjs';
import { LoginIdentity } from '../../core/login-identity';

/**
 * Changement du mot de passe provisoire (première connexion) : le jeton ne porte aucun rôle tant qu'il
 * n'est pas changé. Ensuite la session est fermée et le porteur se reconnecte.
 */
@Component({
  selector: 'ct-change-password-page',
  standalone: true,
  imports: [ReactiveFormsModule, IonHeader, IonToolbar, IonTitle, IonContent, IonList, IonItem, IonInput, IonButton, IonText, IonNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-header><ion-toolbar color="primary"><ion-title>Nouveau mot de passe</ion-title></ion-toolbar></ion-header>
    <ion-content class="ion-padding">
      <p>Votre mot de passe est provisoire : choisissez-en un nouveau pour accéder à vos cartes.</p>
      <form [formGroup]="form" (ngSubmit)="submit()" data-testid="change-password-form">
        <ion-list lines="full">
          <ion-item>
            <ion-input label="Mot de passe actuel" labelPlacement="stacked" type="password" formControlName="currentPassword"
              autocomplete="current-password" data-testid="current-password" />
          </ion-item>
          <ion-item>
            <ion-input label="Nouveau mot de passe" labelPlacement="stacked" type="password" formControlName="newPassword"
              autocomplete="new-password" data-testid="new-password" />
          </ion-item>
        </ion-list>
        <ion-note>10 caractères au moins, avec une minuscule, une majuscule et un chiffre.</ion-note>
        @if (error()) {
          <ion-text color="danger"><p role="alert">{{ error() }}</p></ion-text>
        }
        <ion-button expand="block" type="submit" [disabled]="busy()" data-testid="change-password-submit">Changer</ion-button>
      </form>
    </ion-content>
  `,
})
export class ChangePasswordPageComponent {
  private readonly api = inject(AuthService);
  private readonly session = inject(AuthSession);
  private readonly identity = inject(LoginIdentity);
  private readonly router = inject(Router);

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly form = new FormGroup({
    currentPassword: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    newPassword: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(NEW_PASSWORD_PATTERN)] }),
  });

  protected submit(): void {
    if (this.form.invalid || this.busy()) {
      this.form.markAllAsTouched();
      if (this.form.controls.newPassword.hasError('pattern')) {
        this.error.set('Le nouveau mot de passe ne respecte pas les règles.');
      }
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    this.api
      .changePassword({ changePasswordRequest: this.form.getRawValue() }, 'body', false, { context: withoutRetry() })
      .pipe(switchMap(() => this.session.logout()))
      .subscribe({
        next: () => {
          this.identity.forget();
          void this.router.navigate(['/login'], { queryParams: { changed: 1 }, replaceUrl: true });
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.error.set(toApiError(error).message);
        },
      });
  }
}
