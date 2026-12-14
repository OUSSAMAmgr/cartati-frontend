import { DailyStatement, StatusTotal, TransactionStatus } from '@cartati/shared/api/acquirer';

/** Jour UTC courant (AAAA-MM-JJ) : le relevé du contrat porte sur une journée UTC. */
export function todayUtc(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Nom du fichier de l'export CSV. */
export function statementFileName(merchantId: string, day: string): string {
  return `releve-${merchantId}-${day}.csv`;
}

const ORDER = Object.values(TransactionStatus) as string[];

/** Totaux dans l'ordre du cycle de vie (le contrat renvoie les 6 statuts, même à zéro). */
export function orderedTotals(statement: DailyStatement): StatusTotal[] {
  return [...statement.totals].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
}

/** Nombre total de paiements du jour. */
export function paymentCount(statement: DailyStatement): number {
  return statement.totals.reduce((sum, total) => sum + total.count, 0);
}

/**
 * Déclenche le téléchargement d'un texte (CSV) sans passer par une URL d'API : Blob + lien temporaire.
 * Le BOM UTF-8 permet à Excel d'afficher correctement les accents.
 */
export function downloadText(text: string, fileName: string, type = 'text/csv;charset=utf-8', doc: Document = document): void {
  const url = URL.createObjectURL(new Blob(['﻿', text], { type }));
  const link = doc.createElement('a');
  link.href = url;
  link.download = fileName;
  link.style.display = 'none';
  doc.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
