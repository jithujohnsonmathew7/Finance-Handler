import { formatINR } from '../domain/money';
import { todayISO } from '../domain/format';
import { clip, createExpenseNumber, escapeDriveQuery, notificationFileName } from '../domain/ids';
import { activeAdmins, assertMemberChange, canEditExpense, canSaveReports, canSubmit, isEmail, normaliseEmail, resolveRole } from '../domain/permissions';
import { expenseAppProperties, listItemFromExpense, listItemFromProperties } from '../domain/props';
import {
  DEFAULT_CATEGORIES,
  type Actor,
  type ActionRequest,
  type ExpenseListItem,
  type ExpenseRecord,
  type ExpenseStatus,
  type InstituteConfig,
  type InstituteFolders,
  type Member,
  type MemberRole,
} from '../domain/types';
import { applyAction, DomainError } from '../domain/workflow';
import type { PreparedFile } from '../lib/compress';
import { forceRefresh, getAccessToken } from '../auth/googleAuth';
import { ConflictError, DriveClient, DriveError, type DriveFile } from './drive';

export type LoadedInstitute = {
  folderId: string;
  fileId: string;
  version: string;
  config: InstituteConfig;
};

export type LoadedExpense = {
  fileId: string;
  version: string;
  expense: ExpenseRecord;
};

export type Notice = {
  id: string;
  at: string;
  title: string;
  message: string;
  type: string;
  expenseFileId: string;
  readAt: string | null;
};

export type AuditEvent = {
  id: string;
  at: string;
  actorEmail: string;
  actorName: string;
  action: string;
  entityType: 'expense' | 'institute' | 'member' | 'report';
  entityId: string;
  summary: string;
};

export type SaveResult<T> = { value: T; warning?: string };

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function jsonBlob(value: unknown): Blob {
  return new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
}

function instituteProps(config: InstituteConfig): Record<string, string> {
  return { fh: 'institute', nm: clip(config.name, 80), st: config.status };
}

function isMember(value: unknown): value is Member {
  if (!value || typeof value !== 'object') return false;
  const member = value as Member;
  return typeof member.email === 'string' && (member.role === 'ADMIN' || member.role === 'FINANCE_HEAD' || member.role === 'ACCOUNTS' || member.role === 'USER');
}

export function parseInstitute(value: unknown): InstituteConfig {
  if (!value || typeof value !== 'object') throw new Error('The institute file is unreadable.');
  const data = value as Partial<InstituteConfig>;
  const folders = data.folders;
  if (
    data.schemaVersion !== 1
    || !data.name
    || !folders?.expenses
    || !folders.receipts
    || !folders.reports
    || !folders.notifications
    || !folders.audit
  ) {
    throw new Error('This folder is not a Finance Handler institute.');
  }
  return {
    schemaVersion: 1,
    name: data.name,
    address: data.address ?? '',
    contactEmail: data.contactEmail ?? '',
    currency: 'INR',
    status: data.status === 'inactive' ? 'inactive' : 'active',
    createdAt: data.createdAt || new Date().toISOString(),
    updatedAt: data.updatedAt || new Date().toISOString(),
    categories: Array.isArray(data.categories) && data.categories.length ? data.categories.map(String) : [...DEFAULT_CATEGORIES],
    retainOriginals: data.retainOriginals !== false,
    logoFileId: data.logoFileId ?? null,
    folders,
    members: Array.isArray(data.members) ? data.members.filter(isMember) : [],
  };
}

export function parseExpense(value: unknown): ExpenseRecord {
  if (!value || typeof value !== 'object') throw new Error('This expense file is unreadable.');
  const data = value as ExpenseRecord;
  const statuses: ExpenseStatus[] = ['PENDING_REVIEW', 'IN_REVIEW', 'REIMBURSED', 'REJECTED', 'NEEDS_INFORMATION'];
  if (data.schemaVersion !== 1 || !data.expenseNumber || !data.submittedBy?.email || !statuses.includes(data.status)) {
    throw new Error('This expense file is not a Finance Handler record.');
  }
  return {
    ...data,
    vendorName: data.vendorName || '',
    category: data.category || '',
    notes: data.notes || '',
    messages: data.messages || [],
    history: data.history || [],
    reimbursement: data.reimbursement ?? null,
    review: data.review || { startedByEmail: null, startedByName: null, startedAt: null },
    resubmittedFrom: data.resubmittedFrom || null,
    version: data.version || 1,
  };
}

async function pool<T>(items: T[], limit: number, task: (item: T) => Promise<void>) {
  let index = 0;
  async function worker() {
    while (index < items.length) {
      const current = index;
      index += 1;
      await task(items[current]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
}

function reviewers(config: InstituteConfig): string[] {
  return config.members
    .filter((member) => member.status === 'active' && (member.role === 'ADMIN' || member.role === 'FINANCE_HEAD' || member.role === 'ACCOUNTS'))
    .map((member) => normaliseEmail(member.email));
}

export class Repository {
  constructor(private readonly drive: DriveClient) {}

  private async downloadJson<T>(fileId: string): Promise<T> {
    const blob = await this.drive.downloadBlob(fileId);
    return JSON.parse(await blob.text()) as T;
  }

  async listInstitutes(): Promise<LoadedInstitute[]> {
    const listed = await this.drive.listAll(
      "name = 'institute.json' and appProperties has { key='fh' and value='institute' } and trashed = false",
    );
    const loaded: LoadedInstitute[] = [];
    await pool(listed.files, 4, async (file) => {
      try {
        const folderId = file.parents?.[0];
        if (!folderId) return;
        loaded.push({
          folderId,
          fileId: file.id,
          version: file.version || '',
          config: parseInstitute(await this.downloadJson(file.id)),
        });
      } catch {
        // A similarly named file that is not ours is ignored.
      }
    });
    return loaded.sort((a, b) => a.config.name.localeCompare(b.config.name));
  }

  async openInstitute(folderId: string): Promise<LoadedInstitute> {
    const listed = await this.drive.listAll(
      `name = 'institute.json' and '${escapeDriveQuery(folderId)}' in parents and trashed = false`,
    );
    const file = listed.files[0];
    if (!file) throw new DriveError('No Finance Handler institute was found in that folder.', 404);
    return {
      folderId,
      fileId: file.id,
      version: file.version || '',
      config: parseInstitute(await this.downloadJson(file.id)),
    };
  }

  async createInstitute(input: {
    name: string;
    address: string;
    contactEmail: string;
    actor: Actor;
  }): Promise<LoadedInstitute> {
    const name = input.name.trim().replace(/[\\/]+/g, ' ');
    if (name.length < 2 || name.length > 80) throw new Error('Enter an institute name between 2 and 80 characters.');
    const rootId = await this.drive.ensureFolder('root', 'Finance Handler', 'app-root');
    const folderId = await this.drive.createFolder(name, rootId, { fh: 'institute-folder' });
    const folders: InstituteFolders = {
      expenses: await this.drive.createFolder('Expenses', folderId, { fh: 'folder', kind: 'expenses' }),
      receipts: await this.drive.createFolder('Receipts', folderId, { fh: 'folder', kind: 'receipts' }),
      reports: await this.drive.createFolder('Reports', folderId, { fh: 'folder', kind: 'reports' }),
      notifications: await this.drive.createFolder('Notifications', folderId, { fh: 'folder', kind: 'notifications' }),
      audit: await this.drive.createFolder('Audit', folderId, { fh: 'folder', kind: 'audit' }),
    };
    const now = new Date().toISOString();
    const config: InstituteConfig = {
      schemaVersion: 1,
      name,
      address: input.address.trim(),
      contactEmail: input.contactEmail.trim(),
      currency: 'INR',
      status: 'active',
      createdAt: now,
      updatedAt: now,
      categories: [...DEFAULT_CATEGORIES],
      retainOriginals: true,
      logoFileId: null,
      folders,
      members: [{
        email: normaliseEmail(input.actor.email),
        name: input.actor.name,
        role: 'ADMIN',
        status: 'active',
        addedAt: now,
      }],
    };
    const file = await this.drive.upload({
      name: 'institute.json',
      parentId: folderId,
      blob: jsonBlob(config),
      mimeType: 'application/json',
      appProperties: instituteProps(config),
    });
    await this.writeAudit(folders.audit, {
      id: crypto.randomUUID(),
      at: now,
      actorEmail: input.actor.email,
      actorName: input.actor.name,
      action: 'Institute created',
      entityType: 'institute',
      entityId: folderId,
      summary: `Created ${name}.`,
    });
    return { folderId, fileId: file.id, version: file.version || '', config };
  }

  async updateInstitute(
    loaded: LoadedInstitute,
    mutator: (config: InstituteConfig) => InstituteConfig,
  ): Promise<LoadedInstitute> {
    let current = loaded;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const next = mutator(structuredClone(current.config));
      if (JSON.stringify(next) === JSON.stringify(current.config)) return current;
      next.updatedAt = new Date().toISOString();
      try {
        const file = await this.drive.upload({
          fileId: current.fileId,
          name: 'institute.json',
          blob: jsonBlob(next),
          mimeType: 'application/json',
          appProperties: instituteProps(next),
          version: current.version,
        });
        return { folderId: current.folderId, fileId: file.id, version: file.version || '', config: next };
      } catch (error) {
        if (!(error instanceof ConflictError) || attempt === 2) throw error;
        current = await this.openInstitute(current.folderId);
      }
    }
    throw new ConflictError();
  }

  async ensureMember(loaded: LoadedInstitute, person: { email: string; name: string }, platform: string[]): Promise<LoadedInstitute> {
    const email = normaliseEmail(person.email);
    if (resolveRole(email, loaded.config, platform) === 'BLOCKED') return loaded;
    if (platform.map(normaliseEmail).includes(email) && !loaded.config.members.some((member) => normaliseEmail(member.email) === email)) {
      return loaded;
    }
    return this.updateInstitute(loaded, (config) => {
      if (config.members.some((member) => normaliseEmail(member.email) === email)) return config;
      return {
        ...config,
        members: [...config.members, {
          email,
          name: person.name || email,
          role: 'USER',
          status: 'active',
          addedAt: new Date().toISOString(),
        }],
      };
    });
  }

  async listExpenses(config: InstituteConfig): Promise<{ items: ExpenseListItem[]; truncated: boolean }> {
    const listed = await this.drive.listAll(`'${config.folders.expenses}' in parents and trashed = false`);
    const items: ExpenseListItem[] = [];
    const missing: DriveFile[] = [];
    for (const file of listed.files) {
      const item = listItemFromProperties(file.id, file.appProperties);
      if (item) items.push(item);
      else if (file.name.endsWith('.json')) missing.push(file);
    }
    await pool(missing, 4, async (file) => {
      try {
        items.push(listItemFromExpense(file.id, parseExpense(await this.downloadJson(file.id))));
      } catch {
        // Skip files that are not expenses.
      }
    });
    items.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
    return { items, truncated: listed.truncated };
  }

  async getExpense(fileId: string): Promise<LoadedExpense> {
    const [meta, data] = await Promise.all([this.drive.getFile(fileId), this.downloadJson(fileId)]);
    return { fileId, version: meta.version || '', expense: parseExpense(data) };
  }

  async loadExpenses(fileIds: string[], onProgress?: (done: number, total: number) => void): Promise<ExpenseListItem[]> {
    const items: ExpenseListItem[] = [];
    let done = 0;
    await pool(fileIds, 4, async (fileId) => {
      const loaded = await this.getExpense(fileId);
      items.push(listItemFromExpense(fileId, loaded.expense));
      done += 1;
      onProgress?.(done, fileIds.length);
    });
    return items.sort((a, b) => a.purchaseDate.localeCompare(b.purchaseDate) || a.expenseNumber.localeCompare(b.expenseNumber));
  }

  async createExpense(input: {
    loaded: LoadedInstitute;
    actor: Actor;
    amountPaise: number;
    purpose: string;
    billNumber: string;
    purchaseDate: string;
    vendorName: string;
    category: string;
    notes: string;
    resubmittedFrom: string | null;
    prepared: PreparedFile;
    originalFile: File | null;
  }): Promise<SaveResult<LoadedExpense>> {
    if (input.loaded.config.status !== 'active') throw new Error('This institute is inactive, so new expenses are paused.');
    if (input.actor.role === 'BLOCKED') throw new Error('Your access to this institute is inactive.');
    if (!canSubmit(input.actor.role, true)) throw new Error('Accounts / viewer can view expenses and record payments. This role cannot submit a bill.');
    const now = new Date().toISOString();
    const expenseNumber = createExpenseNumber();
    const monthIndex = Number(input.purchaseDate.slice(5, 7)) - 1;
    const yearFolder = await this.drive.ensureFolder(input.loaded.config.folders.receipts, input.purchaseDate.slice(0, 4), 'year');
    const monthFolder = await this.drive.ensureFolder(
      yearFolder,
      `${input.purchaseDate.slice(5, 7)} ${MONTHS[monthIndex] || ''}`.trim(),
      'month',
    );
    const uploaded: string[] = [];
    try {
      const stored = await this.drive.upload({
        name: `${expenseNumber}-${input.prepared.fileName}`,
        parentId: monthFolder,
        blob: input.prepared.blob,
        mimeType: input.prepared.mimeType,
        appProperties: { fh: 'receipt', no: expenseNumber },
      });
      uploaded.push(stored.id);
      let originalId: string | null = null;
      if (input.originalFile && input.prepared.compressed) {
        const extension = input.originalFile.name.split('.').pop()?.toLowerCase() || 'bin';
        const original = await this.drive.upload({
          name: `${expenseNumber}-original.${extension}`,
          parentId: monthFolder,
          blob: input.originalFile,
          mimeType: input.originalFile.type || 'application/octet-stream',
          appProperties: { fh: 'receipt-original', no: expenseNumber },
        });
        originalId = original.id;
        uploaded.push(original.id);
      }
      const expense = this.blankExpense(input, expenseNumber, now, {
        driveFileId: stored.id,
        originalDriveFileId: originalId,
      });
      const file = await this.drive.upload({
        name: `${expenseNumber}.json`,
        parentId: input.loaded.config.folders.expenses,
        blob: jsonBlob(expense),
        mimeType: 'application/json',
        appProperties: expenseAppProperties(expense),
      });
      const warning = await this.recordExpenseEvent(input.loaded, input.actor, null, expense, 'submitted', file.id);
      return { value: { fileId: file.id, version: file.version || '', expense }, warning };
    } catch (error) {
      await Promise.all(uploaded.map((id) => this.drive.trash(id).catch(() => undefined)));
      throw error;
    }
  }

  private blankExpense(
    input: {
      loaded: LoadedInstitute;
      actor: Actor;
      amountPaise: number;
      purpose: string;
      billNumber: string;
      purchaseDate: string;
      vendorName: string;
      category: string;
      notes: string;
      resubmittedFrom: string | null;
      prepared: PreparedFile;
    },
    expenseNumber: string,
    now: string,
    files: { driveFileId: string; originalDriveFileId: string | null },
  ): ExpenseRecord {
    return {
      schemaVersion: 1,
      expenseNumber,
      instituteId: input.loaded.folderId,
      submittedBy: { email: normaliseEmail(input.actor.email), name: input.actor.name },
      amountPaise: input.amountPaise,
      purpose: input.purpose.trim(),
      billNumber: input.billNumber.trim(),
      purchaseDate: input.purchaseDate,
      vendorName: input.vendorName.trim(),
      category: input.category,
      notes: input.notes.trim(),
      status: 'PENDING_REVIEW',
      submittedAt: now,
      updatedAt: now,
      version: 1,
      attachment: {
        driveFileId: files.driveFileId,
        originalFileName: input.prepared.fileName,
        storedFileName: `${expenseNumber}-${input.prepared.fileName}`,
        mimeType: input.prepared.mimeType,
        originalBytes: input.prepared.originalBytes,
        storedBytes: input.prepared.storedBytes,
        compressed: input.prepared.compressed,
        compressionNote: input.prepared.note,
        originalDriveFileId: files.originalDriveFileId,
      },
      review: { startedByEmail: null, startedByName: null, startedAt: null },
      reimbursement: null,
      messages: [],
      history: [{
        at: now,
        byEmail: input.actor.email,
        byName: input.actor.name,
        action: 'Submitted',
        from: null,
        to: 'PENDING_REVIEW',
        remarks: input.resubmittedFrom ? `Resubmitted from ${input.resubmittedFrom}` : '',
      }],
      resubmittedFrom: input.resubmittedFrom,
    };
  }

  async act(
    loaded: LoadedInstitute,
    fileId: string,
    request: ActionRequest,
    actor: Actor,
  ): Promise<SaveResult<LoadedExpense>> {
    let latest = await this.getExpense(fileId);
    if (latest.expense.instituteId !== loaded.folderId) {
      throw new Error('This expense belongs to a different institute.');
    }
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const next = applyAction(latest.expense, request, actor, new Date().toISOString(), todayISO());
      try {
        const file = await this.drive.upload({
          fileId,
          name: `${next.expenseNumber}.json`,
          blob: jsonBlob(next),
          mimeType: 'application/json',
          appProperties: expenseAppProperties(next),
          version: latest.version,
        });
        const warning = await this.recordExpenseEvent(loaded, actor, latest.expense, next, request.type, fileId);
        return { value: { fileId: file.id, version: file.version || '', expense: next }, warning };
      } catch (error) {
        if (error instanceof DomainError) throw error;
        if (error instanceof ConflictError && attempt === 0) {
          latest = await this.getExpense(fileId);
          continue;
        }
        throw error;
      }
    }
    throw new ConflictError();
  }

  async updateExpense(input: {
    loaded: LoadedInstitute;
    actor: Actor;
    fileId: string;
    amountPaise: number;
    purpose: string;
    billNumber: string;
    purchaseDate: string;
    vendorName: string;
    category: string;
    notes: string;
    prepared: PreparedFile | null;
    originalFile: File | null;
  }): Promise<SaveResult<LoadedExpense>> {
    if (input.loaded.config.status !== 'active') throw new Error('This institute is inactive, so expenses cannot be edited.');
    let latest = await this.getExpense(input.fileId);
    if (latest.expense.instituteId !== input.loaded.folderId) {
      throw new Error('This expense belongs to a different institute.');
    }
    if (!canEditExpense(input.actor, latest.expense, true)) {
      throw new Error('You can edit this expense only while it is pending review or waiting for information.');
    }
    const uploaded: string[] = [];
    try {
      let attachment = latest.expense.attachment;
      if (input.prepared) {
        const monthIndex = Number(input.purchaseDate.slice(5, 7)) - 1;
        const yearFolder = await this.drive.ensureFolder(input.loaded.config.folders.receipts, input.purchaseDate.slice(0, 4), 'year');
        const monthFolder = await this.drive.ensureFolder(
          yearFolder,
          `${input.purchaseDate.slice(5, 7)} ${MONTHS[monthIndex] || ''}`.trim(),
          'month',
        );
        const stored = await this.drive.upload({
          name: `${latest.expense.expenseNumber}-edited-${input.prepared.fileName}`,
          parentId: monthFolder,
          blob: input.prepared.blob,
          mimeType: input.prepared.mimeType,
          appProperties: { fh: 'receipt', no: latest.expense.expenseNumber },
        });
        uploaded.push(stored.id);
        let originalId = attachment.originalDriveFileId;
        if (input.originalFile && input.prepared.compressed) {
          const extension = input.originalFile.name.split('.').pop()?.toLowerCase() || 'bin';
          const original = await this.drive.upload({
            name: `${latest.expense.expenseNumber}-edited-original.${extension}`,
            parentId: monthFolder,
            blob: input.originalFile,
            mimeType: input.originalFile.type || 'application/octet-stream',
            appProperties: { fh: 'receipt-original', no: latest.expense.expenseNumber },
          });
          originalId = original.id;
          uploaded.push(original.id);
        }
        attachment = {
          driveFileId: stored.id,
          originalFileName: input.prepared.fileName,
          storedFileName: `${latest.expense.expenseNumber}-edited-${input.prepared.fileName}`,
          mimeType: input.prepared.mimeType,
          originalBytes: input.prepared.originalBytes,
          storedBytes: input.prepared.storedBytes,
          compressed: input.prepared.compressed,
          compressionNote: input.prepared.note,
          originalDriveFileId: originalId,
        };
      }
      for (let attempt = 0; attempt < 2; attempt += 1) {
        if (!canEditExpense(input.actor, latest.expense, true)) {
          throw new Error('You can edit this expense only while it is pending review or waiting for information.');
        }
        const now = new Date().toISOString();
        const next: ExpenseRecord = {
          ...latest.expense,
          amountPaise: input.amountPaise,
          purpose: input.purpose.trim(),
          billNumber: input.billNumber.trim(),
          purchaseDate: input.purchaseDate,
          vendorName: input.vendorName.trim(),
          category: input.category,
          notes: input.notes.trim(),
          attachment,
          updatedAt: now,
          version: latest.expense.version + 1,
          history: [...latest.expense.history, {
            at: now,
            byEmail: input.actor.email,
            byName: input.actor.name,
            action: 'Edited',
            from: latest.expense.status,
            to: latest.expense.status,
            remarks: input.prepared ? 'Updated the expense and replaced the bill.' : 'Updated the expense details.',
          }],
        };
        try {
          const file = await this.drive.upload({
            fileId: input.fileId,
            name: `${next.expenseNumber}.json`,
            blob: jsonBlob(next),
            mimeType: 'application/json',
            appProperties: expenseAppProperties(next),
            version: latest.version,
          });
          const warning = await this.recordExpenseEvent(input.loaded, input.actor, latest.expense, next, 'edited', input.fileId);
          return { value: { fileId: file.id, version: file.version || '', expense: next }, warning };
        } catch (error) {
          if (error instanceof ConflictError && attempt === 0) {
            latest = await this.getExpense(input.fileId);
            continue;
          }
          throw error;
        }
      }
      throw new ConflictError();
    } catch (error) {
      await Promise.all(uploaded.map((id) => this.drive.trash(id).catch(() => undefined)));
      throw error;
    }
  }

  async replaceReceipt(
    loaded: LoadedInstitute,
    current: LoadedExpense,
    prepared: PreparedFile,
  ): Promise<LoadedExpense> {
    const monthIndex = Number(current.expense.purchaseDate.slice(5, 7)) - 1;
    const yearFolder = await this.drive.ensureFolder(loaded.config.folders.receipts, current.expense.purchaseDate.slice(0, 4), 'year');
    const monthFolder = await this.drive.ensureFolder(
      yearFolder,
      `${current.expense.purchaseDate.slice(5, 7)} ${MONTHS[monthIndex] || ''}`.trim(),
      'month',
    );
    const stored = await this.drive.upload({
      name: `${current.expense.expenseNumber}-updated-${prepared.fileName}`,
      parentId: monthFolder,
      blob: prepared.blob,
      mimeType: prepared.mimeType,
      appProperties: { fh: 'receipt', no: current.expense.expenseNumber },
    });
    const expense: ExpenseRecord = {
      ...current.expense,
      version: current.expense.version + 1,
      updatedAt: new Date().toISOString(),
      attachment: {
        ...current.expense.attachment,
        driveFileId: stored.id,
        originalFileName: prepared.fileName,
        storedFileName: `${current.expense.expenseNumber}-updated-${prepared.fileName}`,
        mimeType: prepared.mimeType,
        originalBytes: prepared.originalBytes,
        storedBytes: prepared.storedBytes,
        compressed: prepared.compressed,
        compressionNote: prepared.note,
      },
    };
    const file = await this.drive.upload({
      fileId: current.fileId,
      name: `${expense.expenseNumber}.json`,
      blob: jsonBlob(expense),
      mimeType: 'application/json',
      appProperties: expenseAppProperties(expense),
      version: current.version,
    });
    return { fileId: file.id, version: file.version || '', expense };
  }

  async listNotices(config: InstituteConfig, email: string): Promise<Notice[]> {
    const name = notificationFileName(email);
    const listed = await this.drive.listAll(
      `name = '${escapeDriveQuery(name)}' and '${config.folders.notifications}' in parents and trashed = false`,
    );
    if (!listed.files[0]) return [];
    const data = await this.downloadJson<{ items?: Notice[] }>(listed.files[0].id);
    return (data.items || []).filter((item) => item?.id && item.title);
  }

  async markNotices(config: InstituteConfig, email: string, ids: string[] | 'all'): Promise<Notice[]> {
    const name = notificationFileName(email);
    const folderId = config.folders.notifications;
    let latest = await this.drive.listAll(`name = '${escapeDriveQuery(name)}' and '${folderId}' in parents and trashed = false`);
    if (!latest.files[0]) return [];
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const file = latest.files[0];
      const meta = await this.drive.getFile(file.id);
      const current = await this.downloadJson<{ items?: Notice[] }>(file.id);
      const items = (current.items || []).map((item) => {
        if (item.readAt) return item;
        if (ids === 'all' || ids.includes(item.id)) return { ...item, readAt: new Date().toISOString() };
        return item;
      });
      try {
        await this.drive.upload({
          fileId: file.id,
          name,
          blob: jsonBlob({ items }),
          mimeType: 'application/json',
          appProperties: { fh: 'notifications', em: clip(normaliseEmail(email), 110) },
          version: meta.version,
        });
        return items;
      } catch (error) {
        if (!(error instanceof ConflictError) || attempt === 2) throw error;
        latest = await this.drive.listAll(`name = '${escapeDriveQuery(name)}' and '${folderId}' in parents and trashed = false`);
      }
    }
    return [];
  }

  async listAudit(config: InstituteConfig): Promise<AuditEvent[]> {
    const listed = await this.drive.listAll(`'${config.folders.audit}' in parents and trashed = false`);
    const files = listed.files
      .filter((file) => file.name.endsWith('.json'))
      .sort((a, b) => (b.appProperties?.at || b.name).localeCompare(a.appProperties?.at || a.name))
      .slice(0, 80);
    const events: AuditEvent[] = [];
    await pool(files, 5, async (file) => {
      try {
        const event = await this.downloadJson<AuditEvent>(file.id);
        if (event?.at && event.action) events.push(event);
      } catch {
        // Skip a damaged audit file rather than hiding the rest.
      }
    });
    return events.sort((a, b) => b.at.localeCompare(a.at));
  }

  audit(config: InstituteConfig, actor: Actor, action: string, summary: string, entityId: string): Promise<string | undefined> {
    return this.writeAudit(config.folders.audit, {
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      actorEmail: actor.email,
      actorName: actor.name,
      action,
      entityType: 'institute',
      entityId,
      summary,
    });
  }

  async saveReport(
    config: InstituteConfig,
    year: string,
    fileName: string,
    blob: Blob,
    mimeType: string,
    actor: Actor,
  ): Promise<string> {
    if (!canSaveReports(actor.role)) throw new Error('Accounts can download reports. A finance head or admin saves them to Drive.');
    const folderId = await this.drive.ensureFolder(config.folders.reports, year, 'report-year');
    await this.drive.upload({
      name: fileName,
      parentId: folderId,
      blob,
      mimeType,
      appProperties: { fh: 'report', yr: year },
    });
    await this.writeAudit(config.folders.audit, {
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      actorEmail: actor.email,
      actorName: actor.name,
      action: 'Report saved',
      entityType: 'report',
      entityId: fileName,
      summary: `Saved ${fileName} to the institute Drive.`,
    });
    return folderId;
  }

  async invite(
    loaded: LoadedInstitute,
    actor: Actor,
    emailRaw: string,
    role: MemberRole,
  ): Promise<SaveResult<LoadedInstitute>> {
    if (actor.role !== 'ADMIN') throw new Error('Only an institute admin can add people.');
    if (!isEmail(emailRaw)) throw new Error('Enter a valid email address.');
    const email = normaliseEmail(emailRaw);
    let permissionId = '';
    try {
      permissionId = await this.drive.share(loaded.folderId, email);
    } catch (error) {
      permissionId = (await this.drive.findPermission(loaded.folderId, email)) || '';
      if (!permissionId) throw error;
    }
    const next = await this.updateInstitute(loaded, (config) => {
      const members = config.members.filter((member) => normaliseEmail(member.email) !== email);
      members.push({
        email,
        name: config.members.find((member) => normaliseEmail(member.email) === email)?.name || email,
        role,
        status: 'active',
        addedAt: new Date().toISOString(),
        ...(permissionId ? { permissionId } : {}),
      });
      if (activeAdmins(members).length === 0) throw new Error('Keep at least one active institute admin.');
      return { ...config, members };
    });
    const warning = await this.writeAudit(next.config.folders.audit, {
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      actorEmail: actor.email,
      actorName: actor.name,
      action: 'Person invited',
      entityType: 'member',
      entityId: email,
      summary: `Shared the institute folder with ${email} as ${role}.`,
    });
    return { value: next, warning };
  }

  async changeMember(
    loaded: LoadedInstitute,
    actor: Actor,
    emailRaw: string,
    change: { role?: MemberRole; status?: 'active' | 'inactive' },
  ): Promise<SaveResult<LoadedInstitute>> {
    if (actor.role !== 'ADMIN') throw new Error('Only an institute admin can change access.');
    const email = normaliseEmail(emailRaw);
    const problem = activeAdmins(
      loaded.config.members.map((member) => normaliseEmail(member.email) === email
        ? { ...member, role: change.role ?? member.role, status: change.status ?? member.status }
        : member),
    ).length === 0
      ? 'Keep at least one active institute admin.'
      : null;
    if (problem) throw new Error(problem);
    let permissionWarning: string | undefined;
    let permissionId = loaded.config.members.find((member) => normaliseEmail(member.email) === email)?.permissionId;
    if (change.status === 'inactive') {
      permissionId = permissionId || await this.drive.findPermission(loaded.folderId, email);
      if (permissionId) {
        try {
          await this.drive.removePermission(loaded.folderId, permissionId);
        } catch {
          permissionWarning = 'They are inactive here, but Google Drive may still share the folder with them. Remove that share in Drive if they should lose access.';
        }
      }
    }
    if (change.status === 'active') {
      try {
        permissionId = await this.drive.share(loaded.folderId, email);
      } catch (error) {
        permissionId = (await this.drive.findPermission(loaded.folderId, email)) || permissionId;
        if (!permissionId) throw error;
      }
    }
    const next = await this.updateInstitute(loaded, (config) => ({
      ...config,
      members: config.members.map((member) => normaliseEmail(member.email) === email
        ? {
          ...member,
          role: change.role ?? member.role,
          status: change.status ?? member.status,
          ...(permissionId ? { permissionId } : {}),
        }
        : member),
    }));
    const auditWarning = await this.writeAudit(next.config.folders.audit, {
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      actorEmail: actor.email,
      actorName: actor.name,
      action: 'Access changed',
      entityType: 'member',
      entityId: email,
      summary: `Updated ${email}.`,
    });
    return { value: next, warning: permissionWarning || auditWarning };
  }

  async removeMember(
    loaded: LoadedInstitute,
    actor: Actor,
    emailRaw: string,
  ): Promise<SaveResult<LoadedInstitute>> {
    if (actor.role !== 'ADMIN') throw new Error('Only an institute admin can remove people.');
    const email = normaliseEmail(emailRaw);
    const problem = assertMemberChange(loaded.config.members, email, 'remove');
    if (problem) throw new Error(problem);
    const member = loaded.config.members.find((item) => normaliseEmail(item.email) === email);
    const permissionId = member?.permissionId || await this.drive.findPermission(loaded.folderId, email);
    if (permissionId) {
      try {
        await this.drive.removePermission(loaded.folderId, permissionId);
      } catch (error) {
        if (!(error instanceof DriveError) || error.status !== 404) {
          throw new Error('Google Drive did not remove their access to the folder, so they were kept on the list. Try again, or remove the share in Drive.');
        }
      }
    }
    const next = await this.updateInstitute(loaded, (config) => ({
      ...config,
      members: config.members.filter((item) => normaliseEmail(item.email) !== email),
    }));
    const warning = await this.writeAudit(next.config.folders.audit, {
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      actorEmail: actor.email,
      actorName: actor.name,
      action: 'Person removed',
      entityType: 'member',
      entityId: email,
      summary: `Removed ${email} from the institute and stopped sharing the folder with them. Their expense records were kept.`,
    });
    return { value: next, warning };
  }

  async uploadLogo(loaded: LoadedInstitute, prepared: PreparedFile): Promise<LoadedInstitute> {
    const extension = prepared.mimeType === 'image/png' ? 'png' : 'jpg';
    const file = await this.drive.upload({
      name: `logo.${extension}`,
      parentId: loaded.folderId,
      blob: prepared.blob,
      mimeType: prepared.mimeType,
      appProperties: { fh: 'logo' },
    });
    const previous = loaded.config.logoFileId;
    const next = await this.updateInstitute(loaded, (config) => ({ ...config, logoFileId: file.id }));
    if (previous && previous !== file.id) await this.drive.trash(previous).catch(() => undefined);
    return next;
  }

  download(fileId: string): Promise<Blob> {
    return this.drive.downloadBlob(fileId);
  }

  private async writeAudit(folderId: string, event: AuditEvent): Promise<string | undefined> {
    try {
      await this.drive.upload({
        name: `${event.at.replace(/[:.]/g, '-')}-${event.id.slice(0, 8)}.json`,
        parentId: folderId,
        blob: jsonBlob(event),
        mimeType: 'application/json',
        appProperties: {
          fh: 'audit',
          at: event.at,
          ac: clip(event.action, 40),
          by: clip(event.actorEmail, 80),
          sm: clip(event.summary, 90),
        },
      });
      return undefined;
    } catch {
      return 'The record was saved, but the audit entry could not be written.';
    }
  }

  private async notify(folderId: string, email: string, notice: Notice): Promise<void> {
    const name = notificationFileName(email);
    let listed = await this.drive.listAll(`name = '${escapeDriveQuery(name)}' and '${folderId}' in parents and trashed = false`);
    if (!listed.files[0]) {
      await this.drive.upload({
        name,
        parentId: folderId,
        blob: jsonBlob({ items: [notice] }),
        mimeType: 'application/json',
        appProperties: { fh: 'notifications', em: clip(email, 110) },
      });
      return;
    }
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const file = listed.files[0];
      const meta = await this.drive.getFile(file.id);
      const current = await this.downloadJson<{ items?: Notice[] }>(file.id);
      const items = [notice, ...(current.items || [])].slice(0, 100);
      try {
        await this.drive.upload({
          fileId: file.id,
          name,
          blob: jsonBlob({ items }),
          mimeType: 'application/json',
          appProperties: { fh: 'notifications', em: clip(email, 110) },
          version: meta.version,
        });
        return;
      } catch (error) {
        if (!(error instanceof ConflictError) || attempt === 2) throw error;
        listed = await this.drive.listAll(`name = '${escapeDriveQuery(name)}' and '${folderId}' in parents and trashed = false`);
        if (!listed.files[0]) throw error;
      }
    }
  }

  private async recordExpenseEvent(
    loaded: LoadedInstitute,
    actor: Actor,
    previous: ExpenseRecord | null,
    next: ExpenseRecord,
    kind: string,
    expenseFileId: string,
  ): Promise<string | undefined> {
    const summary = this.eventSummary(previous, next, kind);
    const auditWarning = await this.writeAudit(loaded.config.folders.audit, {
      id: crypto.randomUUID(),
      at: next.updatedAt,
      actorEmail: actor.email,
      actorName: actor.name,
      action: summary.title,
      entityType: 'expense',
      entityId: next.expenseNumber,
      summary: summary.audit,
    });
    const recipients = new Set<string>();
    if (kind === 'submitted') {
      reviewers(loaded.config)
        .filter((email) => email !== normaliseEmail(actor.email))
        .forEach((email) => recipients.add(email));
      recipients.add(normaliseEmail(next.submittedBy.email));
    } else if (kind === 'provide_info') {
      reviewers(loaded.config).forEach((email) => recipients.add(email));
    } else if (kind !== 'add_internal_note') {
      recipients.add(normaliseEmail(next.submittedBy.email));
      reviewers(loaded.config).forEach((email) => recipients.add(email));
    }
    recipients.delete(normaliseEmail(actor.email));
    if (kind === 'submitted') recipients.add(normaliseEmail(next.submittedBy.email));
    try {
      await pool([...recipients], 3, async (email) => {
        const mine = email === normaliseEmail(next.submittedBy.email);
        await this.notify(loaded.config.folders.notifications, email, {
          id: crypto.randomUUID(),
          at: next.updatedAt,
          title: mine ? summary.memberTitle : summary.financeTitle,
          message: mine ? summary.memberMessage : summary.financeMessage,
          type: kind,
          expenseFileId,
          readAt: null,
        });
      });
    } catch {
      return auditWarning || 'The record was saved, but a notification could not be written.';
    }
    return auditWarning;
  }

  private eventSummary(previous: ExpenseRecord | null, next: ExpenseRecord, kind: string) {
    const amount = formatINR(next.amountPaise);
    const number = next.expenseNumber;
    if (kind === 'submitted') {
      return {
        title: 'Expense submitted',
        audit: `${next.submittedBy.name} submitted ${number} for ${amount}.`,
        memberTitle: 'Expense submitted',
        memberMessage: `${number} for ${amount} is waiting for review.`,
        financeTitle: 'Expense to review',
        financeMessage: `${next.submittedBy.name} submitted ${number} for ${amount}.`,
      };
    }
    if (kind === 'start_review' || kind === 'take_over') {
      return {
        title: kind === 'take_over' ? 'Review taken over' : 'Review started',
        audit: `${next.review.startedByName} is reviewing ${number}.`,
        memberTitle: 'Review started',
        memberMessage: `${next.review.startedByName} started reviewing ${number}.`,
        financeTitle: 'Review in progress',
        financeMessage: `${next.review.startedByName} is reviewing ${number}.`,
      };
    }
    if (kind === 'reject') {
      const reason = next.messages.filter((message) => message.visibility === 'public').at(-1)?.text || '';
      return {
        title: 'Expense rejected',
        audit: `${number} was rejected. ${reason}`.trim(),
        memberTitle: 'Expense rejected',
        memberMessage: reason ? `${number} was rejected. ${reason}` : `${number} was rejected.`,
        financeTitle: 'Expense rejected',
        financeMessage: `${number} was rejected.`,
      };
    }
    if (kind === 'request_info') {
      const question = next.messages.filter((message) => message.visibility === 'public').at(-1)?.text || '';
      return {
        title: 'Information requested',
        audit: `More information was requested for ${number}.`,
        memberTitle: 'More information needed',
        memberMessage: question ? `${number}: ${question}` : `More information was requested for ${number}.`,
        financeTitle: 'Information requested',
        financeMessage: `More information was requested for ${number}.`,
      };
    }
    if (kind === 'provide_info') {
      return {
        title: 'Information provided',
        audit: `${next.submittedBy.name} replied on ${number}.`,
        memberTitle: 'Reply sent',
        memberMessage: `${number} is back in the review queue.`,
        financeTitle: 'Information provided',
        financeMessage: `${next.submittedBy.name} replied on ${number}.`,
      };
    }
    if (kind === 'edited') {
      return {
        title: 'Expense edited',
        audit: `${next.submittedBy.name} edited ${number}. It is now ${amount}.`,
        memberTitle: 'Expense edited',
        memberMessage: `${number} was updated.`,
        financeTitle: 'Expense edited',
        financeMessage: `${next.submittedBy.name} edited ${number}. It is now ${amount}.`,
      };
    }
    if (kind === 'reimburse' && next.reimbursement) {
      const paid = formatINR(next.reimbursement.amountPaise);
      return {
        title: 'Reimbursement recorded',
        audit: `${paid} was recorded as paid for ${number} by ${next.reimbursement.method}.`,
        memberTitle: 'Reimbursement recorded',
        memberMessage: `${number} was marked reimbursed for ${paid}. This confirms a payment already made.`,
        financeTitle: 'Reimbursement recorded',
        financeMessage: `${paid} was recorded for ${number}.`,
      };
    }
    if (kind === 'release_review') {
      return {
        title: 'Returned to pending',
        audit: `${number} was returned to pending review.`,
        memberTitle: 'Back in the queue',
        memberMessage: `${number} is waiting for review again.`,
        financeTitle: 'Returned to pending',
        financeMessage: `${number} was returned to pending review.`,
      };
    }
    return {
      title: previous ? 'Expense updated' : 'Expense saved',
      audit: `${number} was updated.`,
      memberTitle: 'Expense updated',
      memberMessage: `${number} was updated.`,
      financeTitle: 'Expense updated',
      financeMessage: `${number} was updated.`,
    };
  }
}

export function createRepository(): Repository {
  return new Repository(new DriveClient(getAccessToken, forceRefresh));
}
