import { NextRequest, NextResponse } from 'next/server';
import {
  classifyDriveMimeType,
  getDriveFetchStrategy,
} from '@/lib/drive-files';

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_PDF_BYTES = 10 * 1024 * 1024;
const MAX_TEXT_BYTES = 2 * 1024 * 1024;

function extractBearerToken(req: NextRequest): string | null {
  const authHeader = req.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token.length > 0 ? token : null;
}

function isValidDriveFileId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{4,128}$/.test(id);
}

/**
 * GET /api/drive/file?fileId=<id>
 * Loads metadata + editable/viewable content (image data URL, PDF data URL, or Google Doc/text string)
 * from Google Drive using the caller's client-side OAuth Bearer token.
 */
export async function GET(req: NextRequest) {
  const accessToken = extractBearerToken(req);
  if (!accessToken) {
    return NextResponse.json(
      { error: 'Google Drive authorization is required.' },
      { status: 401 }
    );
  }

  const fileId = req.nextUrl.searchParams.get('fileId')?.trim() || '';
  if (!isValidDriveFileId(fileId)) {
    return NextResponse.json(
      { error: 'Invalid Google Drive fileId.' },
      { status: 400 }
    );
  }

  try {
    const metaRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
        fileId
      )}?fields=id,name,mimeType,size,webViewLink,modifiedTime&supportsAllDrives=true`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: 'no-store',
      }
    );

    if (!metaRes.ok) {
      const errText = await metaRes.text().catch(() => '');
      return NextResponse.json(
        {
          error:
            metaRes.status === 401
              ? 'Google Drive session expired. Please sign in with Google again.'
              : `Could not read file metadata from Google Drive (${metaRes.status}).`,
          detail: errText.slice(0, 240),
        },
        { status: metaRes.status === 401 ? 401 : 502 }
      );
    }

    const meta = (await metaRes.json()) as {
      id: string;
      name?: string;
      mimeType?: string;
      size?: string;
      webViewLink?: string;
      modifiedTime?: string;
    };

    const fileName = meta.name || 'Untitled Drive File';
    const mimeType = meta.mimeType || 'application/octet-stream';
    const strategy = getDriveFetchStrategy(mimeType, fileName);
    const kind = classifyDriveMimeType(mimeType, fileName);

    const declaredBytes = meta.size ? Number(meta.size) : 0;
    if (kind === 'image' && declaredBytes > MAX_IMAGE_BYTES) {
      return NextResponse.json(
        { error: 'Image exceeds the 8 MB canvas import limit.' },
        { status: 413 }
      );
    }
    if (kind === 'pdf' && declaredBytes > MAX_PDF_BYTES) {
      return NextResponse.json(
        { error: 'PDF exceeds the 10 MB canvas import limit.' },
        { status: 413 }
      );
    }

    const contentUrl =
      strategy.endpoint === 'export' && strategy.exportMimeType
        ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
            fileId
          )}/export?mimeType=${encodeURIComponent(strategy.exportMimeType)}`
        : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
            fileId
          )}?alt=media&supportsAllDrives=true`;

    const contentRes = await fetch(contentUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    });

    if (!contentRes.ok) {
      return NextResponse.json(
        {
          id: meta.id,
          name: fileName,
          mimeType,
          kind,
          webViewLink: meta.webViewLink,
          contentText:
            kind === 'doc'
              ? `Opened from Google Drive: ${fileName}\n\n(Content preview unavailable for this file type; you can add notes here or open in Drive.)`
              : undefined,
          warning: `Drive returned status ${contentRes.status} while downloading content.`,
        },
        { status: 200 }
      );
    }

    if (kind === 'image') {
      const arrayBuf = await contentRes.arrayBuffer();
      if (arrayBuf.byteLength > MAX_IMAGE_BYTES) {
        return NextResponse.json(
          { error: 'Image exceeds the 8 MB canvas import limit.' },
          { status: 413 }
        );
      }
      const b64 = Buffer.from(arrayBuf).toString('base64');
      const safeMime = mimeType.startsWith('image/') ? mimeType : 'image/png';
      return NextResponse.json({
        id: meta.id,
        name: fileName,
        mimeType: safeMime,
        kind: 'image',
        webViewLink: meta.webViewLink,
        imageDataUrl: `data:${safeMime};base64,${b64}`,
      });
    }

    if (kind === 'pdf') {
      const arrayBuf = await contentRes.arrayBuffer();
      if (arrayBuf.byteLength > MAX_PDF_BYTES) {
        return NextResponse.json(
          { error: 'PDF exceeds the 10 MB canvas import limit.' },
          { status: 413 }
        );
      }
      const b64 = Buffer.from(arrayBuf).toString('base64');
      return NextResponse.json({
        id: meta.id,
        name: fileName,
        mimeType: 'application/pdf',
        kind: 'pdf',
        webViewLink: meta.webViewLink,
        pdfDataUrl: `data:application/pdf;base64,${b64}`,
      });
    }

    // Google Docs / Sheets / Slides / Plain text / Markdown / Other readable files
    const arrayBuf = await contentRes.arrayBuffer();
    const sliced =
      arrayBuf.byteLength > MAX_TEXT_BYTES
        ? arrayBuf.slice(0, MAX_TEXT_BYTES)
        : arrayBuf;
    const text = new TextDecoder('utf-8', { fatal: false }).decode(sliced);

    return NextResponse.json({
      id: meta.id,
      name: fileName,
      mimeType,
      kind: 'doc',
      webViewLink: meta.webViewLink,
      contentText: text,
    });
  } catch (err) {
    console.error('GET /api/drive/file failed:', err);
    return NextResponse.json(
      { error: 'Unexpected error loading file from Google Drive.' },
      { status: 500 }
    );
  }
}

interface DriveSavePayload {
  mode: 'update' | 'create_copy';
  fileId?: string;
  name: string;
  mimeType: string;
  targetDriveMimeType?: string;
  textContent?: string;
  base64Data?: string;
  confirmedByUser?: boolean;
}

/**
 * PATCH /api/drive/file
 * Updates an existing Google Drive file OR saves an edited copy to Google Drive.
 * Requires explicit client confirmation (`confirmedByUser: true`) before mutating user Drive data.
 */
export async function PATCH(req: NextRequest) {
  const accessToken = extractBearerToken(req);
  if (!accessToken) {
    return NextResponse.json(
      { error: 'Google Drive authorization is required.' },
      { status: 401 }
    );
  }

  let body: DriveSavePayload;
  try {
    body = (await req.json()) as DriveSavePayload;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  if (body.confirmedByUser !== true) {
    return NextResponse.json(
      { error: 'Explicit user confirmation is required before modifying Google Drive.' },
      { status: 400 }
    );
  }

  const name = (body.name || 'Thoughtspace File').trim().slice(0, 180);
  const uploadMimeType = (body.mimeType || 'text/plain').trim();

  let contentBuffer: Buffer;
  if (typeof body.base64Data === 'string' && body.base64Data.length > 0) {
    const cleaned = body.base64Data.replace(/^data:[^;]+;base64,/, '');
    contentBuffer = Buffer.from(cleaned, 'base64');
    if (contentBuffer.byteLength > MAX_IMAGE_BYTES) {
      return NextResponse.json(
        { error: 'Edited file exceeds upload limit.' },
        { status: 413 }
      );
    }
  } else if (typeof body.textContent === 'string') {
    contentBuffer = Buffer.from(body.textContent, 'utf-8');
  } else {
    return NextResponse.json(
      { error: 'No edited content provided to save.' },
      { status: 400 }
    );
  }

  try {
    if (body.mode === 'update' && body.fileId && isValidDriveFileId(body.fileId)) {
      const updateRes = await fetch(
        `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(
          body.fileId
        )}?uploadType=media&fields=id,name,mimeType,webViewLink,modifiedTime`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': uploadMimeType,
          },
          body: new Uint8Array(contentBuffer),
        }
      );

      if (!updateRes.ok) {
        const errText = await updateRes.text().catch(() => '');
        return NextResponse.json(
          {
            error:
              updateRes.status === 401
                ? 'Google Drive session expired. Please sign in with Google again.'
                : `Google Drive could not update the file (${updateRes.status}). Try saving as a new copy.`,
            detail: errText.slice(0, 240),
          },
          { status: updateRes.status === 401 ? 401 : 502 }
        );
      }

      const updated = (await updateRes.json()) as {
        id: string;
        name: string;
        mimeType: string;
        webViewLink?: string;
      };
      return NextResponse.json({ saved: updated, mode: 'update' });
    }

    // Create a new file copy in Google Drive using multipart/related upload
    const boundary = `thoughtspace_${Date.now().toString(36)}`;
    const metadata: Record<string, string> = { name };
    if (body.targetDriveMimeType) {
      metadata.mimeType = body.targetDriveMimeType;
    }

    const preamble = Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(
        metadata
      )}\r\n--${boundary}\r\nContent-Type: ${uploadMimeType}\r\n\r\n`,
      'utf-8'
    );
    const epilogue = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf-8');
    const multipartBody = Buffer.concat([preamble, contentBuffer, epilogue]);

    const createRes = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,webViewLink,modifiedTime',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: new Uint8Array(multipartBody),
      }
    );

    if (!createRes.ok) {
      const errText = await createRes.text().catch(() => '');
      return NextResponse.json(
        {
          error:
            createRes.status === 401
              ? 'Google Drive session expired. Please sign in with Google again.'
              : `Could not save copy to Google Drive (${createRes.status}).`,
          detail: errText.slice(0, 240),
        },
        { status: createRes.status === 401 ? 401 : 502 }
      );
    }

    const created = (await createRes.json()) as {
      id: string;
      name: string;
      mimeType: string;
      webViewLink?: string;
    };

    return NextResponse.json({ saved: created, mode: 'create_copy' });
  } catch (err) {
    console.error('PATCH /api/drive/file failed:', err);
    return NextResponse.json(
      { error: 'Unexpected error saving file to Google Drive.' },
      { status: 500 }
    );
  }
}
