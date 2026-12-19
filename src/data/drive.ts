import { beginRequest, endRequest } from '../lib/pending';

const DRIVE = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';

export type DriveFile = {
  id: string;
  name: string;
  mimeType?: string;
  modifiedTime?: string;
  size?: string;
  version?: string;
  headRevisionId?: string;
  parents?: string[];
  appProperties?: Record<string, string>;
};

export class DriveError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'DriveError';
    this.status = status;
  }
}

export class ConflictError extends DriveError {
  constructor() {
    super('Someone else updated this record. Reload it and try again.', 412);
    this.name = 'ConflictError';
  }
}

async function googleMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as {
      error?: { message?: string; errors?: { reason?: string }[] };
    };
    const reason = body.error?.errors?.[0]?.reason || '';
    const message = body.error?.message || '';
    if (reason === 'accessNotConfigured' || /has not been used in project|it is disabled/i.test(message)) {
      return 'Enable the Google Drive API on the same Cloud project as this sign-in client, then try again.';
    }
    if (response.status === 401) return 'Your Google session expired. Sign in again.';
    if (response.status === 404) return 'That Google Drive item is not available to this account.';
    if (reason === 'insufficientFilePermissions') return 'This Google account cannot change that Drive item.';
    if (/insufficient authentication scopes/i.test(message)) {
      return 'Google did not grant Drive access. Sign out, then sign in again and allow Drive. If Google shows a checkbox for Drive, tick it before you click Continue.';
    }
    return message || `Google Drive returned status ${response.status}.`;
  } catch {
    return `Google Drive returned status ${response.status}.`;
  }
}

function withVersion(file: DriveFile): DriveFile {
  return file.version == null ? file : { ...file, version: String(file.version) };
}

export class DriveClient {
  constructor(
    private readonly getToken: () => Promise<string>,
    private readonly forceRefresh: () => Promise<string>,
  ) {}

  private async request(url: string, init: RequestInit, retry = true): Promise<Response> {
    beginRequest();
    try {
      const accessToken = await this.getToken();
      const headers = new Headers(init.headers);
      headers.set('Authorization', `Bearer ${accessToken}`);
      let response: Response;
      try {
        response = await fetch(url, { ...init, headers });
      } catch {
        throw new DriveError('Could not reach Google Drive. Check your connection and try again.', 0);
      }
      if (response.status === 401 && retry) {
        await this.forceRefresh();
        return this.request(url, init, false);
      }
      return response;
    } finally {
      endRequest();
    }
  }

  private async ok<T>(response: Response): Promise<T> {
    if (response.status === 412) throw new ConflictError();
    if (!response.ok) throw new DriveError(await googleMessage(response), response.status);
    return response.json() as Promise<T>;
  }

  async listAll(query: string): Promise<{ files: DriveFile[]; truncated: boolean }> {
    const files: DriveFile[] = [];
    let pageToken = '';
    let truncated = false;
    do {
      const params = new URLSearchParams({
        q: query,
        spaces: 'drive',
        pageSize: '100',
        fields: 'nextPageToken,files(id,name,mimeType,modifiedTime,size,version,headRevisionId,parents,appProperties)',
        supportsAllDrives: 'true',
        includeItemsFromAllDrives: 'true',
      });
      if (pageToken) params.set('pageToken', pageToken);
      const body = await this.ok<{ files?: DriveFile[]; nextPageToken?: string }>(
        await this.request(`${DRIVE}/files?${params}`, { method: 'GET' }),
      );
      files.push(...(body.files ?? []).map(withVersion));
      pageToken = body.nextPageToken ?? '';
      if (pageToken && files.length >= 2000) {
        truncated = true;
        break;
      }
    } while (pageToken);
    return { files, truncated };
  }

  async createFolder(name: string, parentId: string | null, appProperties?: Record<string, string>): Promise<string> {
    const file = await this.ok<DriveFile>(
      await this.request(`${DRIVE}/files?supportsAllDrives=true&fields=id`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          mimeType: 'application/vnd.google-apps.folder',
          ...(parentId ? { parents: [parentId] } : {}),
          ...(appProperties ? { appProperties } : {}),
        }),
      }),
    );
    return file.id;
  }

  async ensureFolder(parentId: string, name: string, kind: string): Promise<string> {
    const parent = parentId === 'root' ? "'root' in parents" : `'${parentId}' in parents`;
    const found = await this.listAll(
      `name = '${name.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}' and ${parent} and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
    );
    if (found.files[0]) return found.files[0].id;
    return this.createFolder(name, parentId === 'root' ? null : parentId, { fh: 'folder', kind });
  }

  async upload(input: {
    name: string;
    blob: Blob;
    mimeType: string;
    parentId?: string;
    fileId?: string;
    version?: string;
    appProperties?: Record<string, string>;
  }): Promise<DriveFile> {
    const boundary = `fh_${crypto.randomUUID()}`;
    const meta = {
      name: input.name,
      ...(input.parentId && !input.fileId ? { parents: [input.parentId] } : {}),
      ...(input.appProperties ? { appProperties: input.appProperties } : {}),
    };
    const head = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${input.mimeType}\r\n\r\n`;
    const body = new Blob([head, input.blob, `\r\n--${boundary}--`]);
    if (input.fileId && input.version) {
      const current = await this.getFile(input.fileId);
      if ((current.version || '') !== input.version) throw new ConflictError();
    }
    const headers: Record<string, string> = { 'Content-Type': `multipart/related; boundary=${boundary}` };
    const url = input.fileId
      ? `${UPLOAD}/files/${input.fileId}?uploadType=multipart&supportsAllDrives=true&fields=id,name,version,headRevisionId,parents,appProperties`
      : `${UPLOAD}/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,version,headRevisionId,parents,appProperties`;
    return withVersion(await this.ok<DriveFile>(await this.request(url, { method: input.fileId ? 'PATCH' : 'POST', headers, body })));
  }

  async getFile(fileId: string): Promise<DriveFile> {
    const params = new URLSearchParams({
      fields: 'id,name,mimeType,modifiedTime,size,version,headRevisionId,parents,appProperties',
      supportsAllDrives: 'true',
    });
    return withVersion(await this.ok(await this.request(`${DRIVE}/files/${encodeURIComponent(fileId)}?${params}`, { method: 'GET' })));
  }

  async downloadBlob(fileId: string): Promise<Blob> {
    const response = await this.request(`${DRIVE}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`, {
      method: 'GET',
    });
    if (!response.ok) throw new DriveError(await googleMessage(response), response.status);
    return response.blob();
  }

  async trash(fileId: string): Promise<void> {
    const response = await this.request(`${DRIVE}/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    });
    if (!response.ok) throw new DriveError(await googleMessage(response), response.status);
  }

  async share(fileId: string, email: string): Promise<string> {
    const response = await this.request(
      `${DRIVE}/files/${encodeURIComponent(fileId)}/permissions?supportsAllDrives=true&sendNotificationEmail=true&fields=id`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'writer', type: 'user', emailAddress: email }),
      },
    );
    if (response.ok) {
      const body = (await response.json()) as { id: string };
      return body.id;
    }
    if (response.status === 409) {
      const existing = await this.findPermission(fileId, email);
      if (existing) return existing;
    }
    throw new DriveError(await googleMessage(response), response.status);
  }

  async findPermission(fileId: string, email: string): Promise<string | undefined> {
    const response = await this.request(
      `${DRIVE}/files/${encodeURIComponent(fileId)}/permissions?supportsAllDrives=true&fields=permissions(id,emailAddress)`,
      { method: 'GET' },
    );
    if (!response.ok) throw new DriveError(await googleMessage(response), response.status);
    const body = (await response.json()) as { permissions?: { id: string; emailAddress?: string }[] };
    return body.permissions?.find((item) => item.emailAddress?.toLowerCase() === email.toLowerCase())?.id;
  }

  async removePermission(fileId: string, permissionId: string): Promise<void> {
    const response = await this.request(
      `${DRIVE}/files/${encodeURIComponent(fileId)}/permissions/${encodeURIComponent(permissionId)}?supportsAllDrives=true`,
      { method: 'DELETE' },
    );
    if (response.status === 204 || response.ok) return;
    throw new DriveError(await googleMessage(response), response.status);
  }
}
