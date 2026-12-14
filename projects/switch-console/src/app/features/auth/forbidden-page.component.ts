import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { AuthSession } from '@cartati/shared';

/** Rôle insuffisant (roleGuard) : la console est réservée aux rôles ADMIN et RESILIENCE_TESTER. */
@Component({
  selector: 'ct-forbidden-page',
  standalone: true,
  imports: [MatButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="ct-page" data-testid="forbidden">
      <h1>Accès refusé</h1>
      <p>La console du switch est réservée aux administrateurs et aux testeurs de résilience (rôles ADMIN et RESILIENCE_TESTER).</p>
      @if (session.isAuthenticated()) {
        <button mat-stroked-button type="button" (click)="session.logout().subscribe()">Changer de compte</button>
      }
    </section>
  `,
})
export class ForbiddenPageComponent {
  protected readonly session = inject(AuthSession);
}
