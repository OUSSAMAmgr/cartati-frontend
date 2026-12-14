import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { AuthSession } from '@cartati/shared';

/** Rôle insuffisant (roleGuard) : le terminal et l'espace commerçant sont réservés au rôle MERCHANT. */
@Component({
  selector: 'ct-forbidden-page',
  standalone: true,
  imports: [MatButtonModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="ct-page" data-testid="forbidden">
      <h1>Accès refusé</h1>
      <p>Cet espace est réservé aux commerçants.</p>
      <a mat-stroked-button routerLink="/shop">Retour à la boutique</a>
      @if (session.isAuthenticated()) {
        <button mat-button type="button" (click)="session.logout().subscribe()">Changer de compte</button>
      }
    </section>
  `,
})
export class ForbiddenPageComponent {
  protected readonly session = inject(AuthSession);
}
