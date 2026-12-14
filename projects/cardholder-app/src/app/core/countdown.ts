import { DestroyRef, Signal, inject, signal } from '@angular/core';

/**
 * Horloge de l'écran (Date.now() relu toutes les `periodMs`), arrêtée à la destruction de l'écran.
 * Sert aux comptes à rebours : validité d'une carte virtuelle, durée de vie d'un QR de paiement.
 * À appeler dans un contexte d'injection (constructeur d'un composant ou d'un store d'écran).
 */
export function injectNow(periodMs = 1_000): Signal<number> {
  const now = signal(Date.now());
  const timer = setInterval(() => now.set(Date.now()), periodMs);
  inject(DestroyRef).onDestroy(() => clearInterval(timer));
  return now.asReadonly();
}

/** Millisecondes restantes avant `until` (0 si passé ou date illisible). */
export function remainingMs(until: string | Date | undefined | null, now: number): number {
  if (!until) {
    return 0;
  }
  const end = until instanceof Date ? until.getTime() : Date.parse(until);
  return Number.isNaN(end) ? 0 : Math.max(0, end - now);
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Durée restante lisible : « 3 h 05 min » au-delà d'une heure, « 12:07 » (minutes:secondes) en dessous,
 * « expirée » à zéro. Arrondi à la seconde supérieure : on n'affiche jamais 0 s tant qu'il reste du temps.
 */
export function formatRemaining(ms: number): string {
  if (ms <= 0) {
    return 'expirée';
  }
  const totalSeconds = Math.ceil(ms / 1_000);
  const hours = Math.floor(totalSeconds / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  return hours > 0 ? `${hours} h ${pad(minutes)} min` : `${pad(minutes)}:${pad(seconds)}`;
}
