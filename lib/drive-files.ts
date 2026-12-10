import type { AttachedFileKind } from './types';

export const GOOGLE_DOC_MIME = 'application/vnd.google-apps.document';
export const GOOGLE_SHEET_MIME = 'application/vnd.google-apps.spreadsheet';
export const GOOGLE_SLIDE_MIME = 'application/vnd.google-apps.presentation';

export function classifyDriveMimeType(
  mimeType: string,
  fileName = ''
): AttachedFileKind {
  const normalized = (mimeType || '').toLowerCase();
  const lowerName = (fileName || '').toLowerCase();

  if (
    normalized.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|svg|bmp)$/i.test(lowerName)
  ) {
    return 'image';
  }

  if (normalized === 'application/pdf' || lowerName.endsWith('.pdf')) {
    return 'pdf';
  }

  if (
    normalized === GOOGLE_DOC_MIME ||
    normalized === GOOGLE_SHEET_MIME ||
    normalized === GOOGLE_SLIDE_MIME ||
    normalized.startsWith('text/') ||
    normalized === 'application/json' ||
    normalized === 'application/rtf' ||
    normalized === 'application/msword' ||
    normalized ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    /\.(txt|md|markdown|csv|json|doc|docx|rtf)$/i.test(lowerName)
  ) {
    return 'doc';
  }

  return 'other';
}

export interface DriveFetchStrategy {
  kind: AttachedFileKind;
  endpoint: 'export' | 'media';
  exportMimeType?: string;
}

export function getDriveFetchStrategy(
  mimeType: string,
  fileName = ''
): DriveFetchStrategy {
  const normalized = (mimeType || '').toLowerCase();
  const kind = classifyDriveMimeType(normalized, fileName);

  if (normalized === GOOGLE_DOC_MIME || normalized === GOOGLE_SLIDE_MIME) {
    return { kind: 'doc', endpoint: 'export', exportMimeType: 'text/plain' };
  }
  if (normalized === GOOGLE_SHEET_MIME) {
    return { kind: 'doc', endpoint: 'export', exportMimeType: 'text/csv' };
  }
  return { kind, endpoint: 'media' };
}

export interface DriveSaveStrategy {
  mode: 'update' | 'create_copy';
  uploadMimeType: string;
  targetDriveMimeType?: string;
  suggestedName: string;
}

export function computeDriveSaveStrategy(params: {
  kind: AttachedFileKind;
  fileName: string;
  originalMimeType: string;
  driveFileId?: string;
  preferOverwrite?: boolean;
}): DriveSaveStrategy {
  const baseName = params.fileName.trim() || 'Thoughtspace Note';
  const origMime = (params.originalMimeType || '').toLowerCase();

  if (params.kind === 'image') {
    const canOverwrite = Boolean(params.driveFileId && params.preferOverwrite);
    return {
      mode: canOverwrite ? 'update' : 'create_copy',
      uploadMimeType: 'image/png',
      suggestedName: baseName.endsWith('.png')
        ? baseName
        : `${baseName.replace(/\.[^/.]+$/, '')}-edited.png`,
    };
  }

  if (params.kind === 'pdf') {
    // Save user's bilingual notes + annotation summary alongside the PDF as a Google Doc
    return {
      mode: 'create_copy',
      uploadMimeType: 'text/plain',
      targetDriveMimeType: GOOGLE_DOC_MIME,
      suggestedName: `${baseName.replace(/\.pdf$/i, '')} — Thoughtspace Notes`,
    };
  }

  // Document / Text file
  const canOverwrite = Boolean(
    params.driveFileId &&
      params.preferOverwrite &&
      (origMime === GOOGLE_DOC_MIME || origMime.startsWith('text/'))
  );

  return {
    mode: canOverwrite ? 'update' : 'create_copy',
    uploadMimeType: 'text/plain',
    targetDriveMimeType:
      !canOverwrite && origMime === GOOGLE_DOC_MIME
        ? GOOGLE_DOC_MIME
        : undefined,
    suggestedName: canOverwrite
      ? baseName
      : `${baseName.replace(/\.[^/.]+$/, '')} (Edited)`,
  };
}

/**
 * Splits edited doc prose or PDF margin notes into clean, distinct canvas thought lines.
 */
export function extractDocumentSnippets(text: string, maxItems = 8): string[] {
  const rawLines = text
    .split(/\n+/)
    .map((line) => line.replace(/^[-*•\d.)\s]+/, '').trim())
    .filter((line) => line.length >= 4);

  const unique: string[] = [];
  const seen = new Set<string>();
  for (const line of rawLines) {
    const key = line.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(line.length > 220 ? `${line.slice(0, 217)}…` : line);
    if (unique.length >= maxItems) break;
  }
  return unique;
}
