import { ChangeDetectionStrategy, Component } from '@angular/core';
import { IonApp, IonRouterOutlet } from '@ionic/angular/standalone';
import { initNativeShell } from './core/native-shell';
import { OfflineBannerComponent } from './core/offline-banner.component';

@Component({
  selector: 'ct-root',
  standalone: true,
  imports: [IonApp, IonRouterOutlet, OfflineBannerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-app>
      <ct-offline-banner />
      <ion-router-outlet />
    </ion-app>
  `,
})
export class AppComponent {
  constructor() {
    void initNativeShell();
  }
}
