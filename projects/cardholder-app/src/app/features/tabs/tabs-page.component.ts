import { ChangeDetectionStrategy, Component } from '@angular/core';
import { IonIcon, IonLabel, IonTabBar, IonTabButton, IonTabs } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { chatbubbleEllipsesOutline, homeOutline, qrCodeOutline, receiptOutline } from 'ionicons/icons';

/** Navigation principale du porteur : chaque onglet garde sa pile d'écrans (accueil → détail de carte). */
@Component({
  selector: 'ct-tabs-page',
  standalone: true,
  imports: [IonTabs, IonTabBar, IonTabButton, IonIcon, IonLabel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-tabs>
      <ion-tab-bar slot="bottom">
        <ion-tab-button tab="home" data-testid="tab-home">
          <ion-icon name="home-outline" aria-hidden="true" />
          <ion-label>Accueil</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="operations" data-testid="tab-operations">
          <ion-icon name="receipt-outline" aria-hidden="true" />
          <ion-label>Opérations</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="wallet" data-testid="tab-wallet">
          <ion-icon name="qr-code-outline" aria-hidden="true" />
          <ion-label>Portefeuille</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="inbox" data-testid="tab-inbox">
          <ion-icon name="chatbubble-ellipses-outline" aria-hidden="true" />
          <ion-label>SMS</ion-label>
        </ion-tab-button>
      </ion-tab-bar>
    </ion-tabs>
  `,
})
export class TabsPageComponent {
  constructor() {
    addIcons({ homeOutline, receiptOutline, qrCodeOutline, chatbubbleEllipsesOutline });
  }
}
