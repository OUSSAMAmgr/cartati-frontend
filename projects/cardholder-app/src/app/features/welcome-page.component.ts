import { ChangeDetectionStrategy, Component } from '@angular/core';
import { IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular/standalone';

/** Écran provisoire du squelette (remplacé par la connexion au CFL-60). */
@Component({
  selector: 'ct-welcome-page',
  standalone: true,
  imports: [IonHeader, IonToolbar, IonTitle, IonContent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-header><ion-toolbar color="primary"><ion-title>CARTATI</ion-title></ion-toolbar></ion-header>
    <ion-content class="ion-padding"><p data-testid="welcome">Application porteur</p></ion-content>
  `,
})
export class WelcomePageComponent {}
