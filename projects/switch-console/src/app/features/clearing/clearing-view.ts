import { ClearingFile, ClearingRunRequest, ClearingTrigger } from '@cartati/shared/api/switch';

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const IDENTIFIER_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export function isDay(value: string): boolean {
  return DAY_PATTERN.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

/** Jour UTC courant (AAAA-MM-JJ). */
export function todayUtc(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export const TRIGGER_LABELS: Readonly<Record<ClearingTrigger, string>> = {
  SCHEDULED: 'Planifié (23:01 UTC)',
  MANUAL: 'Manuel (console)',
};

/**
 * Demande de compensation manuelle : journée et émetteur facultatifs (le switch prend la journée en cours,
 * jusqu'à maintenant, et tous les émetteurs). Les valeurs invalides sont omises.
 */
export function toRunRequest(businessDate: string, issuerId: string): ClearingRunRequest {
  const request: { -readonly [K in keyof ClearingRunRequest]: ClearingRunRequest[K] } = {};
  if (isDay(businessDate.trim())) {
    request.businessDate = businessDate.trim();
  }
  if (IDENTIFIER_PATTERN.test(issuerId.trim())) {
    request.issuerId = issuerId.trim();
  }
  return request;
}

/** Nom du CSV téléchargé : compensation-<émetteur>-<journée>-<n°>.csv */
export function clearingFileName(file: ClearingFile): string {
  const issuer = file.issuerId.replace(/[^A-Za-z0-9_-]/g, '_');
  return `compensation-${issuer}-${file.businessDate}-${file.sequence}.csv`;
}

/** Fichiers du plus récent au plus ancien (date de production). */
export function newestFirst(files: readonly ClearingFile[]): ClearingFile[] {
  return [...files].sort((a, b) => b.generatedAt.localeCompare(a.generatedAt));
}

/** Empreinte abrégée pour l'affichage (l'empreinte complète reste en infobulle). */
export function shortChecksum(checksum: string): string {
  return checksum.length > 16 ? `${checksum.slice(0, 8)}…${checksum.slice(-8)}` : checksum;
}

/**
 * Déclenche le téléchargement d'un texte (CSV) : Blob + lien temporaire, BOM UTF-8 pour Excel.
 * Le contenu n'est jamais mis dans une URL d'API ni conservé.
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
