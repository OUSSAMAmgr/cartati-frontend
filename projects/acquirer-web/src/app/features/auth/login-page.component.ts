import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Router } from '@angular/router';
import { AuthSession, toApiError } from '@cartati/shared';

/** Après connexion : l'URL demandée (interne uniquement), sinon le terminal. */
export function safeReturnUrl(returnUrl: string | null | undefined): string {
  return returnUrl && returnUrl.startsWith('/') && !returnUrl.startsWith('//') && !returnUrl.startsWith('/login')
    ? returnUrl
    : '/terminal';
}

/**
 * Connexion du commerçant (terminal et espace commerçant). Access token en mémoire seulement (AuthSession) :
 * un rechargement de la page redemande la connexion.
 */
@Component({
  selector: 'ct-login-page',
  standalone: true,
  imports: [ReactiveFormsModule, MatCardModule, MatFormFieldModule, MatInputModule, MatButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="ct-page narrow">
      <mat-card>
        <mat-card-header><mat-card-title>Espace commerçant</mat-card-title></mat-card-header>
        <mat-card-content>
          @if (changed()) {
            <p class="info" data-testid="password-changed">Mot de passe changé : connectez-vous avec le nouveau.</p>
          }
          <form [formGroup]="form" (ngSubmit)="submit()" data-testid="login-form">
            <mat-form-field appearance="outline">
              <mat-label>Téléphone</mat-label>
              <input matInput formControlName="phoneNumber" autocomplete="username" inputmode="tel" data-testid="login-phone" />
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>Mot de passe</mat-label>
              <input matInput type="password" formControlName="password" autocomplete="current-password" data-testid="login-password" />
            </mat-form-field>
            @if (error()) {
              <p class="error" role="alert" data-testid="login-error">{{ error() }}</p>
            }
            <button mat-flat-button color="primary" type="submit" [disabled]="busy()" data-testid="login-submit">Se connecter</button>
          </form>
        </mat-card-content>
      </mat-card>
    </section>
  `,
  styles: `
    .narrow { max-width: 420px; }
    form { display: flex; flex-direction: column; gap: 4px; }
    .error { color: #b3261e; }
    .info { color: #1b5e20; }
  `,
})
export class LoginPageComponent {
  private readonly session = inject(AuthSession);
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
    const { phoneNumber, password } = this.form.getRawValue();
    this.busy.set(true);
    this.error.set(null);
    this.session.login(phoneNumber.trim(), password).subscribe({
      next: (user) => {
        this.busy.set(false);
        const target = user.passwordChangeRequired ? '/change-password' : safeReturnUrl(this.returnUrl());
        void this.router.navigateByUrl(target);
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.form.controls.password.reset();
        this.error.set(toApiError(error).message);
      },
    });
  }
}
