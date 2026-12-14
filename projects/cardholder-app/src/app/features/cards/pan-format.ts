/** PAN complet affiché par groupes de 4 chiffres (lisibilité). Jamais journalisé ni stocké. */
export function groupPan(pan: string): string {
  return pan.replace(/\D/g, '').replace(/(\d{4})(?=\d)/g, '$1 ');
}

/** « MM/AA » */
export function formatExpiry(month: number | undefined, year: number | undefined): string {
  if (!month || !year) {
    return '';
  }
  return `${String(month).padStart(2, '0')}/${String(year % 100).padStart(2, '0')}`;
}
