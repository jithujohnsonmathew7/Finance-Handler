import { formatINR, parseRupeesToPaise } from './money';
import { canViewAll, isAccounts, isFinance, normaliseEmail } from './permissions';
import {
  PAYMENT_METHODS,
  type ActionRequest,
  type ActionType,
  type Actor,
  type ExpenseMessage,
  type ExpenseRecord,
  type ExpenseStatus,
  type PaymentMethod,
} from './types';

export class DomainError extends Error {}

function clone(expense: ExpenseRecord): ExpenseRecord {
  return structuredClone(expense);
}

function pushHistory(
  expense: ExpenseRecord,
  actor: Actor,
  action: string,
  from: ExpenseStatus | null,
  to: ExpenseStatus,
  remarks: string,
  now: string,
) {
  expense.history.push({
    at: now,
    byEmail: actor.email,
    byName: actor.name,
    action,
    from,
    to,
    remarks,
  });
}

function pushMessage(expense: ExpenseRecord, message: ExpenseMessage) {
  expense.messages.push(message);
}

export function actionsFor(expense: ExpenseRecord, actor: Actor): ActionType[] {
  if (actor.role === 'BLOCKED') return [];
  const finance = isFinance(actor.role);
  const accounts = isAccounts(actor.role);
  const submitter = normaliseEmail(actor.email) === normaliseEmail(expense.submittedBy.email);
  const reviewer = expense.review.startedByEmail;
  const isReviewer = reviewer ? normaliseEmail(reviewer) === normaliseEmail(actor.email) : false;
  const admin = actor.role === 'ADMIN';
  const lockedByOther = expense.status === 'IN_REVIEW' && Boolean(reviewer) && !isReviewer;
  const out = new Set<ActionType>();

  if (finance && expense.status === 'PENDING_REVIEW') out.add('start_review');

  if (finance && lockedByOther) out.add('take_over');

  if (finance && expense.status === 'IN_REVIEW' && (isReviewer || !reviewer || admin)) {
    out.add('release_review');
    out.add('reimburse');
  }

  if (accounts && expense.status === 'IN_REVIEW') out.add('reimburse');

  const canDecide = finance && (!lockedByOther || admin);
  if (canDecide && ['PENDING_REVIEW', 'IN_REVIEW', 'NEEDS_INFORMATION'].includes(expense.status)) {
    out.add('reject');
  }
  if (canDecide && (expense.status === 'PENDING_REVIEW' || expense.status === 'IN_REVIEW')) {
    out.add('request_info');
  }
  if (submitter && expense.status === 'NEEDS_INFORMATION') out.add('provide_info');
  if (finance) out.add('add_internal_note');
  return [...out];
}

export function visibleMessages(expense: ExpenseRecord, role: Actor['role']): ExpenseMessage[] {
  if (canViewAll(role)) return expense.messages;
  return expense.messages.filter((message) => message.visibility === 'public');
}

function requireAction(expense: ExpenseRecord, actor: Actor, type: ActionType) {
  if (!actionsFor(expense, actor).includes(type)) {
    throw new DomainError('You cannot do that with this expense in its current state.');
  }
}

function requireText(value: string, label: string) {
  const text = value.trim();
  if (text.length < 3) throw new DomainError(`${label} needs at least 3 characters.`);
  if (text.length > 2000) throw new DomainError(`${label} is too long.`);
  return text;
}

function methodRule(method: PaymentMethod) {
  return PAYMENT_METHODS.find((item) => item.id === method);
}

export function applyAction(
  current: ExpenseRecord,
  request: ActionRequest,
  actor: Actor,
  now: string,
  today: string,
): ExpenseRecord {
  if (current.reimbursement && request.type === 'reimburse') {
    throw new DomainError('This expense already has a reimbursement record.');
  }
  requireAction(current, actor, request.type);
  const expense = clone(current);
  const from = expense.status;

  if (request.type === 'start_review') {
    expense.status = 'IN_REVIEW';
    expense.review = { startedByEmail: actor.email, startedByName: actor.name, startedAt: now };
    pushHistory(expense, actor, 'Started review', from, expense.status, '', now);
  }

  if (request.type === 'take_over') {
    const previous = expense.review.startedByName || expense.review.startedByEmail || 'another finance head';
    expense.review = { startedByEmail: actor.email, startedByName: actor.name, startedAt: now };
    pushHistory(expense, actor, 'Took over review', from, expense.status, `Previous reviewer: ${previous}`, now);
  }

  if (request.type === 'release_review') {
    expense.status = 'PENDING_REVIEW';
    expense.review = { startedByEmail: null, startedByName: null, startedAt: null };
    pushHistory(expense, actor, 'Returned to pending', from, expense.status, '', now);
  }

  if (request.type === 'reject') {
    const reason = requireText(request.reason, 'A rejection reason');
    expense.status = 'REJECTED';
    pushMessage(expense, {
      id: crypto.randomUUID(),
      at: now,
      byEmail: actor.email,
      byName: actor.name,
      visibility: 'public',
      text: reason,
    });
    pushHistory(expense, actor, 'Rejected', from, expense.status, reason, now);
  }

  if (request.type === 'request_info') {
    const message = requireText(request.message, 'The information request');
    expense.status = 'NEEDS_INFORMATION';
    pushMessage(expense, {
      id: crypto.randomUUID(),
      at: now,
      byEmail: actor.email,
      byName: actor.name,
      visibility: 'public',
      text: message,
    });
    pushHistory(expense, actor, 'Requested information', from, expense.status, message, now);
  }

  if (request.type === 'provide_info') {
    const message = requireText(request.message, 'Your reply');
    expense.status = 'PENDING_REVIEW';
    expense.review = { startedByEmail: null, startedByName: null, startedAt: null };
    pushMessage(expense, {
      id: crypto.randomUUID(),
      at: now,
      byEmail: actor.email,
      byName: actor.name,
      visibility: 'public',
      text: message,
    });
    pushHistory(expense, actor, 'Information provided', from, expense.status, message, now);
  }

  if (request.type === 'add_internal_note') {
    const message = requireText(request.message, 'A note');
    pushMessage(expense, {
      id: crypto.randomUUID(),
      at: now,
      byEmail: actor.email,
      byName: actor.name,
      visibility: 'internal',
      text: message,
    });
    pushHistory(expense, actor, 'Internal note', from, expense.status, '', now);
  }

  if (request.type === 'reimburse') {
    if (expense.reimbursement) throw new DomainError('This expense already has a reimbursement record.');
    const rule = methodRule(request.method);
    if (!rule) throw new DomainError('Choose a payment method.');
    if (!Number.isInteger(request.amountPaise) || request.amountPaise <= 0) {
      throw new DomainError('Enter the amount that was paid.');
    }
    if (request.amountPaise > expense.amountPaise) {
      throw new DomainError('The reimbursed amount cannot be more than the expense.');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(request.date)) throw new DomainError('Enter a valid payment date.');
    if (request.date > today) throw new DomainError('The payment date cannot be in the future.');
    if (request.date < expense.purchaseDate) {
      throw new DomainError('The payment date cannot be earlier than the purchase date.');
    }
    const reference = request.transactionReference.trim();
    if (rule.reference === 'required' && reference.length < 3) {
      throw new DomainError('Enter the transaction reference for this payment method.');
    }
    if (reference.length > 80) throw new DomainError('The transaction reference is too long.');
    const remarks = request.remarks.trim();
    if (remarks.length > 2000) throw new DomainError('The payment remarks are too long.');
    expense.reimbursement = {
      byEmail: actor.email,
      byName: actor.name,
      amountPaise: request.amountPaise,
      date: request.date,
      method: request.method,
      transactionReference: reference,
      remarks,
      recordedAt: now,
    };
    expense.status = 'REIMBURSED';
    if (remarks) {
      pushMessage(expense, {
        id: crypto.randomUUID(),
        at: now,
        byEmail: actor.email,
        byName: actor.name,
        visibility: 'public',
        text: remarks,
      });
    }
    const partial = request.amountPaise < expense.amountPaise ? 'Partial payment. ' : '';
    pushHistory(
      expense,
      actor,
      'Marked reimbursed',
      from,
      expense.status,
      `${partial}Paid ${formatINR(request.amountPaise)} by ${rule.label}${reference ? `, reference ${reference}` : ''}.`,
      now,
    );
  }

  expense.updatedAt = now;
  expense.version += 1;
  return expense;
}

export function validateNewExpense(input: {
  amountRaw: string;
  purpose: string;
  billNumber: string;
  purchaseDate: string;
  vendorName: string;
  category: string;
  notes: string;
  categories: string[];
  today: string;
  hasFile: boolean;
}): { amountPaise: number } | { errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const amount = parseRupeesToPaise(input.amountRaw);
  if ('error' in amount) errors.amount = amount.error;
  const purpose = input.purpose.trim();
  if (purpose.length < 3) errors.purpose = 'Describe the expense in a few words.';
  if (purpose.length > 500) errors.purpose = 'Keep the purpose under 500 characters.';
  const bill = input.billNumber.trim();
  if (!bill) errors.billNumber = 'Enter the bill or invoice number.';
  if (bill.length > 80) errors.billNumber = 'The bill number is too long.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.purchaseDate)) errors.purchaseDate = 'Choose the purchase date.';
  else if (input.purchaseDate > input.today) errors.purchaseDate = 'The purchase date cannot be in the future.';
  else if (input.purchaseDate < '2000-01-01') errors.purchaseDate = 'The purchase date is too far in the past.';
  if (input.vendorName.trim().length > 120) errors.vendorName = 'The vendor name is too long.';
  if (input.notes.trim().length > 2000) errors.notes = 'The notes are too long.';
  if (input.category && !input.categories.includes(input.category)) {
    errors.category = 'Choose a category from the institute list.';
  }
  if (!input.hasFile) errors.file = 'Attach the bill, receipt, or invoice.';
  if (Object.keys(errors).length) return { errors };
  if ('error' in amount) return { errors };
  return { amountPaise: amount.paise };
}

export const ACCEPTED_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'pdf'];

export function validateAttachment(file: { name: string; type: string; size: number }): string | null {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  const type = file.type.toLowerCase();
  const pdf = type === 'application/pdf' || extension === 'pdf';
  const image =
    type === 'image/jpeg' ||
    type === 'image/jpg' ||
    type === 'image/png' ||
    type === 'image/webp' ||
    ['jpg', 'jpeg', 'png', 'webp'].includes(extension);
  if (!pdf && !image) return 'Attach a JPG, PNG, or PDF.';
  const limit = pdf ? 20 * 1024 * 1024 : 15 * 1024 * 1024;
  if (file.size > limit) return pdf ? 'PDFs must be 20 MB or smaller.' : 'Images must be 15 MB or smaller.';
  if (file.size <= 0) return 'That file is empty.';
  return null;
}
