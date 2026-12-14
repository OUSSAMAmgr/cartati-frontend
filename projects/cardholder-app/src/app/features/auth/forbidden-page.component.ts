import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AuthSession } from '@cartati/shared';
import { IonButton, IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular/standalone';

/** Utilisateur connecté sans le rôle CLIENT (commerçant, agent…) : l'app porteur ne lui sert à rien. */
@Component({
  selector: 'ct-forbidden-page',
  standalone: true,
  imports: [IonHeader, IonToolbar, IonTitle, IonContent, IonButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-header><ion-toolbar color="primary"><ion-title>Accès refusé</ion-title></ion-toolbar></ion-header>
    <ion-content class="ion-padding">
      <p data-testid="forbidden">Cette application est réservée aux porteurs de carte.</p>
      <ion-button expand="block" fill="outline" (click)="logout()">Se déconnecter</ion-button>
    </ion-content>
  `,
})
export class ForbiddenPageComponent {
  private readonly session = inject(AuthSession);

  protected logout(): void {
    this.session.logout().subscribe();
  }
}
