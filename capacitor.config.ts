import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Packaging Android (Capacitor 6) de l'app porteur : la build web de `cardholder-app`, copiée dans l'APK.
 * Le CLI Capacitor s'exécute à la racine du workspace (package.json) ; le projet natif est dans
 * projects/cardholder-app/android. Construction : `npm run android:apk` (scripts/build-android.sh).
 *
 * Réseau (démo sur émulateur) : la WebView sert l'app en http://localhost (origine autorisée par le CORS de la
 * gateway, contexte sécurisé pour Chromium : crypto.randomUUID, stockage) et appelle la gateway en clair sur
 * http://10.0.2.2:8080 (la machine hôte vue de l'émulateur) : pas de contenu mixte https → http. Le trafic en
 * clair n'est permis que vers 10.0.2.2 et localhost (res/xml/network_security_config.xml). En production :
 * gateway en HTTPS, `androidScheme: 'https'` et aucune exception de trafic en clair.
 */
const config: CapacitorConfig = {
  appId: 'ma.cartati.porteur',
  appName: 'CARTATI Porteur',
  webDir: 'dist/cardholder-app/browser',
  android: {
    path: 'projects/cardholder-app/android',
    allowMixedContent: false,
  },
  server: { androidScheme: 'http' },
  plugins: {
    SplashScreen: { launchShowDuration: 3000, launchAutoHide: false, backgroundColor: '#1a4fa0', showSpinner: false },
    StatusBar: { style: 'DARK', backgroundColor: '#1a4fa0', overlaysWebView: false },
  },
};

export default config;
