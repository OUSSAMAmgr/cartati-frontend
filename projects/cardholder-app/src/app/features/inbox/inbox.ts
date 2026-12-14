import { Notification, NotificationTypeEnum } from '@cartati/shared/api/issuer';

export const INBOX_PAGE_SIZE = 30;
/** Rythme de lecture de la boîte SMS tant qu'elle est affichée */
export const INBOX_POLL_MS = 5_000;

export const NOTIFICATION_TYPE_LABELS: Readonly<Record<NotificationTypeEnum, string>> = {
  OTP: 'Code de confirmation',
  PAYMENT_ALERT: 'Alerte de paiement',
  CARD_EVENT: 'Carte',
};

/**
 * Code à 6 chiffres d'un SMS d'OTP, mis en avant à l'écran. C'est le seul endroit où l'OTP apparaît :
 * il n'est ni journalisé ni conservé (la boîte est relue depuis l'émetteur).
 */
export function otpCodeOf(notification: Notification): string | null {
  if (notification.type !== NotificationTypeEnum.OTP) {
    return null;
  }
  return /\b(\d{6})\b/.exec(notification.message)?.[1] ?? null;
}

/** Un SMS d'OTP n'est plus utile après sa durée de vie (5 min chez l'émetteur) : affiché grisé. */
export const OTP_TTL_MS = 5 * 60_000;

export function isOtpStale(notification: Notification, now: number = Date.now()): boolean {
  return notification.type === NotificationTypeEnum.OTP && now - Date.parse(notification.sentAt) > OTP_TTL_MS;
}
