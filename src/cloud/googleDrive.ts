import {
  mergeLibraries,
  parseLibrary,
  serializeLibrary,
  type LibrarySnapshot,
  type MergeResult,
} from './library';

/**
 * Minimal Google Drive v3 client for the saved-writings library.
 *
 * The library lives in the app's hidden `appDataFolder`, which only Cadence
 * can read (scope `drive.appdata`); it does not touch the user's other files.
 */

export const LIBRARY_FILE_NAME = 'cadence-library.json';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';

export class DriveApiError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = 'DriveApiError';
  }
}

export interface DriveFileRef {
  id: string;
  createdTime?: string;
  modifiedTime?: string;
}

export interface DriveLibraryClient {
  listLibraryFiles(): Promise<DriveFileRef[]>;
  download(fileId: string): Promise<string>;
  create(content: string): Promise<DriveFileRef>;
  update(fileId: string, content: string): Promise<DriveFileRef>;
  remove(fileId: string): Promise<void>;
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

async function readError(res: Response): Promise<DriveApiError> {
  let detail = '';
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    detail = body.error?.message ?? '';
  } catch {
    // Non-JSON error body
  }
  return new DriveApiError(
    `Google Drive request failed (${res.status})${detail ? `: ${detail}` : ''}`,
    res.status
  );
}

export function createDriveClient(
  getAccessToken: () => string,
  fetchImpl: FetchLike = (input, init) => fetch(input, init)
): DriveLibraryClient {
  const request = async (url: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${getAccessToken()}`);
    const res = await fetchImpl(url, { ...init, headers });
    if (!res.ok) throw await readError(res);
    return res;
  };

  return {
    async listLibraryFiles() {
      const params = new URLSearchParams({
        spaces: 'appDataFolder',
        q: `name = '${LIBRARY_FILE_NAME}' and trashed = false`,
        fields: 'files(id,createdTime,modifiedTime)',
        orderBy: 'createdTime',
        pageSize: '10',
      });
      const res = await request(`${API}/files?${params}`);
      const body = (await res.json()) as { files?: DriveFileRef[] };
      return body.files ?? [];
    },

    async download(fileId) {
      const res = await request(`${API}/files/${encodeURIComponent(fileId)}?alt=media`);
      return res.text();
    },

    async create(content) {
      const boundary = `cadence-${Math.random().toString(36).slice(2)}`;
      const metadata = {
        name: LIBRARY_FILE_NAME,
        parents: ['appDataFolder'],
        mimeType: 'application/json',
      };
      const body =
        `--${boundary}\r\n` +
        'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
        `${JSON.stringify(metadata)}\r\n` +
        `--${boundary}\r\n` +
        'Content-Type: application/json\r\n\r\n' +
        `${content}\r\n` +
        `--${boundary}--`;
      const res = await request(
        `${UPLOAD_API}/files?uploadType=multipart&fields=id,createdTime,modifiedTime`,
        {
          method: 'POST',
          headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
          body,
        }
      );
      return (await res.json()) as DriveFileRef;
    },

    async update(fileId, content) {
      const res = await request(
        `${UPLOAD_API}/files/${encodeURIComponent(fileId)}?uploadType=media&fields=id,createdTime,modifiedTime`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: content,
        }
      );
      return (await res.json()) as DriveFileRef;
    },

    async remove(fileId) {
      await request(`${API}/files/${encodeURIComponent(fileId)}`, { method: 'DELETE' });
    },
  };
}

/**
 * One full sync round: download the Drive copy, merge it with the local
 * library, and upload the result if Drive is behind.
 *
 * If two devices raced to create the library file, all copies are merged into
 * the oldest one and the extras are removed.
 */
export async function syncLibraryWithDrive(
  client: DriveLibraryClient,
  local: LibrarySnapshot,
  now = Date.now()
): Promise<MergeResult> {
  const files = await client.listLibraryFiles();

  let remote: LibrarySnapshot = { writings: [], deleted: {} };
  for (const file of files) {
    const parsed = parseLibrary(await client.download(file.id));
    if (!parsed) {
      // Never overwrite a file we cannot read; the user may need its contents.
      throw new Error(
        'The Rhymer’s Notepad library in Google Drive is unreadable, so sync stopped to avoid overwriting it.'
      );
    }
    const combined = mergeLibraries(remote, parsed);
    remote = { writings: combined.writings, deleted: combined.deleted };
  }

  const merged = mergeLibraries(local, remote);
  const content = serializeLibrary(merged, now);

  if (files.length === 0) {
    await client.create(content);
  } else {
    if (merged.remoteChanged || files.length > 1) {
      await client.update(files[0].id, content);
    }
    for (const extra of files.slice(1)) {
      await client.remove(extra.id);
    }
  }

  return merged;
}
