import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  GOOGLE_DOC_MIME,
  GOOGLE_SHEET_MIME,
  classifyDriveMimeType,
  computeDriveSaveStrategy,
  extractDocumentSnippets,
  getDriveFetchStrategy,
} from './drive-files.ts';

describe('drive-files pure helpers', () => {
  it('classifies Drive and local MIME types accurately', () => {
    assert.equal(classifyDriveMimeType('image/png', 'sketch.png'), 'image');
    assert.equal(classifyDriveMimeType('application/pdf', 'paper.pdf'), 'pdf');
    assert.equal(classifyDriveMimeType(GOOGLE_DOC_MIME, 'Essay'), 'doc');
    assert.equal(classifyDriveMimeType('text/markdown', 'notes.md'), 'doc');
    assert.equal(classifyDriveMimeType('application/octet-stream', 'archive.bin'), 'other');
  });

  it('selects export endpoint for Google Workspace native docs and media for binaries', () => {
    const docStrat = getDriveFetchStrategy(GOOGLE_DOC_MIME, 'Proposal');
    assert.equal(docStrat.endpoint, 'export');
    assert.equal(docStrat.exportMimeType, 'text/plain');

    const sheetStrat = getDriveFetchStrategy(GOOGLE_SHEET_MIME, 'Budget');
    assert.equal(sheetStrat.endpoint, 'export');
    assert.equal(sheetStrat.exportMimeType, 'text/csv');

    const pdfStrat = getDriveFetchStrategy('application/pdf', 'Spec.pdf');
    assert.equal(pdfStrat.endpoint, 'media');
    assert.equal(pdfStrat.kind, 'pdf');
  });

  it('computes safe Drive save strategies for docs, images, and PDFs', () => {
    const overwriteDoc = computeDriveSaveStrategy({
      kind: 'doc',
      fileName: 'Research Notes',
      originalMimeType: GOOGLE_DOC_MIME,
      driveFileId: 'file_123',
      preferOverwrite: true,
    });
    assert.equal(overwriteDoc.mode, 'update');
    assert.equal(overwriteDoc.uploadMimeType, 'text/plain');

    const pdfNotes = computeDriveSaveStrategy({
      kind: 'pdf',
      fileName: 'Architecture.pdf',
      originalMimeType: 'application/pdf',
      driveFileId: 'file_pdf',
      preferOverwrite: true,
    });
    assert.equal(pdfNotes.mode, 'create_copy');
    assert.equal(pdfNotes.targetDriveMimeType, GOOGLE_DOC_MIME);
    assert.match(pdfNotes.suggestedName, /Thoughtspace Notes/);
  });

  it('extracts deduplicated clean thought snippets from document text', () => {
    const snippets = extractDocumentSnippets(
      '- First insight on spatial thinking\n* Second insight in العربية\n- First insight on spatial thinking\nhi\n3. Third actionable step',
      5
    );
    assert.deepEqual(snippets, [
      'First insight on spatial thinking',
      'Second insight in العربية',
      'Third actionable step',
    ]);
  });
});
