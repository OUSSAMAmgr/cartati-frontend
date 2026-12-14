import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Router } from '@angular/router';
import { AuthSession, toApiError, withoutRetry } from '@cartati/shared';
import { AuthService } from '@cartati/shared/api/user';
import { switchMap } from 'rxjs';

/** Règle du contrat user.yaml : 10 à 64 caractères, une minuscule, une majuscule et un chiffre. */
export const NEW_PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{10,64}$/;

/**
 * Changement du mot de passe provisoire (première connexion) : le jeton ne porte aucun rôle tant qu'il n'est
 * pas changé. Ensuite la session est fermée et le commerçant se reconnecte (nouveau jeton avec son rôle).
 */
@Component({
  selector: 'ct-change-password-page',
  standalone: true,
  imports: [ReactiveFormsModule, MatCardModule, MatFormFieldModule, MatInputModule, MatButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="ct-page narrow">
      <mat-card>
        <mat-card-header><mat-card-title>Changer le mot de passe provisoire</mat-card-title></mat-card-header>
        <mat-card-content>
          <form [formGroup]="form" (ngSubmit)="submit()">
            <mat-form-field appearance="outline">
              <mat-label>Mot de passe actuel</mat-label>
              <input matInput type="password" formControlName="currentPassword" autocomplete="current-password" />
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>Nouveau mot de passe</mat-label>
              <input matInput type="password" formControlName="newPassword" autocomplete="new-password" />
              <mat-hint>10 caractères au moins, avec une minuscule, une majuscule et un chiffre</mat-hint>
            </mat-form-field>
            @if (error()) {
              <p class="error" role="alert">{{ error() }}</p>
            }
            <button mat-flat-button color="primary" type="submit" [disabled]="busy()">Changer</button>
          </form>
        </mat-card-content>
      </mat-card>
    </section>
  `,
  styles: `
    .narrow { max-width: 420px; }
    form { display: flex; flex-direction: column; gap: 12px; }
    .error { color: #b3261e; }
  `,
})
export class ChangePasswordPageComponent {
  private readonly api = inject(AuthService);
  private readonly session = inject(AuthSession);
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
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    this.api
      .changePassword({ changePasswordRequest: this.form.getRawValue() }, 'body', false, { context: withoutRetry() })
      .pipe(switchMap(() => this.session.logout()))
      .subscribe({
        next: () => void this.router.navigate(['/login'], { queryParams: { changed: 1 } }),
        error: (error: unknown) => {
          this.busy.set(false);
          this.error.set(toApiError(error).message);
        },
      });
  }
}
