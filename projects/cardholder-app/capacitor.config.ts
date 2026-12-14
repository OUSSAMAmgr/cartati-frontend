import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Packaging Android (Capacitor 6) de l'app porteur : la même build web, copiée dans l'APK.
 *   npx ng build cardholder-app && cd projects/cardholder-app && npx cap sync android   (build Android : L22)
 */
const config: CapacitorConfig = {
  appId: 'ma.cartati.porteur',
  appName: 'CARTATI Porteur',
  webDir: '../../dist/cardholder-app/browser',
  android: { path: 'android' },
};

export default config;
