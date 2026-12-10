'use client';

export interface PickedDriveFile {
  id: string;
  name: string;
  mimeType: string;
  url?: string;
  iconUrl?: string;
}

interface GooglePickerDocument {
  id?: string;
  name?: string;
  mimeType?: string;
  url?: string;
  iconUrl?: string;
}

interface GooglePickerResponse {
  action: string;
  docs?: GooglePickerDocument[];
}

interface GooglePickerInstance {
  setVisible: (visible: boolean) => void;
}

interface GooglePickerBuilder {
  addView: (view: unknown) => GooglePickerBuilder;
  enableFeature: (feature: string) => GooglePickerBuilder;
  setOAuthToken: (token: string) => GooglePickerBuilder;
  setOrigin: (origin: string) => GooglePickerBuilder;
  setTitle: (title: string) => GooglePickerBuilder;
  setCallback: (cb: (data: GooglePickerResponse) => void) => GooglePickerBuilder;
  build: () => GooglePickerInstance;
}

interface GooglePickerNamespace {
  Action: { PICKED: string; CANCEL: string };
  Feature: { MULTISELECT_ENABLED: string; SUPPORT_DRIVES: string };
  ViewId: {
    DOCS: string;
    DOCUMENTS: string;
    PDFS: string;
    DOCS_IMAGES: string;
  };
  DocsView: new (viewId?: string) => {
    setIncludeFolders?: (include: boolean) => unknown;
    setSelectFolderEnabled?: (enabled: boolean) => unknown;
    setLabel?: (label: string) => unknown;
  };
  DocsUploadView: new () => unknown;
  PickerBuilder: new () => GooglePickerBuilder;
}

interface GapiWindow extends Window {
  gapi?: {
    load: (name: string, options: { callback: () => void; onerror?: () => void }) => void;
  };
  google?: {
    picker?: GooglePickerNamespace;
  };
}

let pickerLoadPromise: Promise<GooglePickerNamespace> | null = null;

function loadGooglePickerApi(): Promise<GooglePickerNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Picker is only available in the browser.'));
  }

  const win = window as GapiWindow;
  if (win.google?.picker) {
    return Promise.resolve(win.google.picker);
  }
  if (pickerLoadPromise) return pickerLoadPromise;

  pickerLoadPromise = new Promise<GooglePickerNamespace>((resolve, reject) => {
    const loadPickerModule = () => {
      if (!win.gapi) {
        pickerLoadPromise = null;
        reject(new Error('Google API loader failed to initialize.'));
        return;
      }
      win.gapi.load('picker', {
        callback: () => {
          if (win.google?.picker) {
            resolve(win.google.picker);
          } else {
            pickerLoadPromise = null;
            reject(new Error('Google Picker library failed to load.'));
          }
        },
        onerror: () => {
          pickerLoadPromise = null;
          reject(new Error('Could not load Google Picker widget.'));
        },
      });
    };

    if (win.gapi) {
      loadPickerModule();
      return;
    }

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://apis.google.com/js/api.js"]'
    );
    if (existing) {
      existing.addEventListener('load', loadPickerModule, { once: true });
      existing.addEventListener(
        'error',
        () => {
          pickerLoadPromise = null;
          reject(new Error('Could not load https://apis.google.com/js/api.js'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://apis.google.com/js/api.js';
    script.async = true;
    script.defer = true;
    script.onload = loadPickerModule;
    script.onerror = () => {
      pickerLoadPromise = null;
      reject(new Error('Network error loading Google Picker script.'));
    };
    document.head.appendChild(script);
  });

  return pickerLoadPromise;
}

/**
 * Opens the official Google Drive Picker widget (no developer key; iframe-safe origin).
 * Supports picking Images, PDFs, Google Docs, and uploading files to Drive.
 */
export async function openGoogleDrivePicker(
  accessToken: string
): Promise<PickedDriveFile[]> {
  const pickerNs = await loadGooglePickerApi();

  const ancestorOrigins = window.location.ancestorOrigins;
  const pickerOrigin =
    ancestorOrigins && ancestorOrigins.length > 0
      ? ancestorOrigins[ancestorOrigins.length - 1]
      : window.location.origin;

  return new Promise<PickedDriveFile[]>((resolve) => {
    const allView = new pickerNs.DocsView(pickerNs.ViewId.DOCS);
    allView.setIncludeFolders?.(true);
    allView.setLabel?.('All Drive Files');

    const docsView = new pickerNs.DocsView(pickerNs.ViewId.DOCUMENTS);
    docsView.setLabel?.('Google Docs');

    const pdfView = new pickerNs.DocsView(pickerNs.ViewId.PDFS);
    pdfView.setLabel?.('PDFs');

    const imagesView = new pickerNs.DocsView(pickerNs.ViewId.DOCS_IMAGES);
    imagesView.setLabel?.('Images');

    const uploadView = new pickerNs.DocsUploadView();

    const picker = new pickerNs.PickerBuilder()
      .setTitle('Pick Images, PDFs, or Google Docs for Thoughtspace')
      .addView(allView)
      .addView(docsView)
      .addView(pdfView)
      .addView(imagesView)
      .addView(uploadView)
      .enableFeature(pickerNs.Feature.MULTISELECT_ENABLED)
      .enableFeature(pickerNs.Feature.SUPPORT_DRIVES)
      .setOAuthToken(accessToken)
      .setOrigin(pickerOrigin)
      .setCallback((data: GooglePickerResponse) => {
        if (data.action === pickerNs.Action.PICKED && Array.isArray(data.docs)) {
          const picked: PickedDriveFile[] = data.docs
            .filter((d): d is GooglePickerDocument & { id: string } =>
              typeof d.id === 'string' && d.id.length > 0
            )
            .map((d) => ({
              id: d.id,
              name: d.name || 'Untitled Drive File',
              mimeType: d.mimeType || 'application/octet-stream',
              url: d.url,
              iconUrl: d.iconUrl,
            }));
          resolve(picked);
        } else if (data.action === pickerNs.Action.CANCEL) {
          resolve([]);
        }
      })
      .build();

    picker.setVisible(true);
  });
}
