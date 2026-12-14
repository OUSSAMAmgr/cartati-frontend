import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { isNativePlatform } from './runtime';

/** Couleur de la barre d'outils (thème) : barre d'état assortie sur Android */
export const STATUS_BAR_COLOR = '#1a4fa0';

export interface NativeShellPlugins {
  readonly statusBar: Pick<typeof StatusBar, 'setStyle' | 'setBackgroundColor'>;
  readonly splashScreen: Pick<typeof SplashScreen, 'hide'>;
}

/**
 * Habillage natif (Android) au démarrage : barre d'état aux couleurs de l'app (icônes claires), puis l'écran de
 * démarrage est masqué une fois Angular affiché (launchAutoHide: false dans capacitor.config.ts). Rien sur le web.
 * Une erreur de plugin n'empêche jamais l'app de s'afficher.
 */
export async function initNativeShell(
  native: boolean = isNativePlatform(),
  plugins: NativeShellPlugins = { statusBar: StatusBar, splashScreen: SplashScreen },
): Promise<void> {
  if (!native) {
    return;
  }
  try {
    await plugins.statusBar.setStyle({ style: Style.Dark });
    await plugins.statusBar.setBackgroundColor({ color: STATUS_BAR_COLOR });
  } catch {
    // barre d'état non configurable (ancienne version d'Android) : sans conséquence
  } finally {
    await plugins.splashScreen.hide().catch(() => undefined);
  }
}
