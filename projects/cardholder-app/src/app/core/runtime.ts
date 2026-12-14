import { Capacitor } from '@capacitor/core';

/**
 * Une seule base de code pour le web et Android : seules ces valeurs dépendent de la plateforme.
 * Web : même origine (Nginx de l'image ou proxy de ng serve relaie /api vers la gateway).
 * Android (Capacitor) : l'application est servie par la WebView (http://localhost), l'API est appelée
 * directement sur la gateway. 10.0.2.2 = machine hôte vue depuis l'émulateur Android (voir capacitor.config.ts).
 */
export const NATIVE_GATEWAY_URL = 'http://10.0.2.2:8080';

export function isNativePlatform(): boolean {
  return Capacitor.isNativePlatform();
}

export function apiBaseUrl(native: boolean = isNativePlatform()): string {
  return native ? NATIVE_GATEWAY_URL : '';
}
