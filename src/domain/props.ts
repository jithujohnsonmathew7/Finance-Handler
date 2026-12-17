import { clip } from './ids';
import { EXPENSE_STATUSES, type ExpenseListItem, type ExpenseRecord, type ExpenseStatus } from './types';

export function expenseAppProperties(expense: ExpenseRecord): Record<string, string> {
  return {
    fh: 'expense',
    st: expense.status,
    ap: String(expense.amountPaise),
    rp: String(expense.reimbursement?.amountPaise ?? 0),
    em: clip(expense.submittedBy.email, 110),
    sn: clip(expense.submittedBy.name, 80),
    pu: clip(expense.purpose, 90),
    bn: clip(expense.billNumber, 60),
    pd: expense.purchaseDate,
    sa: expense.submittedAt,
    ca: clip(expense.category, 40),
    no: expense.expenseNumber,
    vn: clip(expense.vendorName, 60),
    pm: expense.reimbursement?.method ?? '',
    rd: expense.reimbursement?.date ?? '',
    tx: clip(expense.reimbursement?.transactionReference ?? '', 40),
  };
}

function isStatus(value: string | undefined): value is ExpenseStatus {
  return EXPENSE_STATUSES.includes(value as ExpenseStatus);
}

export function listItemFromExpense(fileId: string, expense: ExpenseRecord): ExpenseListItem {
  return {
    fileId,
    expenseNumber: expense.expenseNumber,
    amountPaise: expense.amountPaise,
    reimbursedPaise: expense.reimbursement?.amountPaise ?? 0,
    status: expense.status,
    purpose: expense.purpose,
    billNumber: expense.billNumber,
    purchaseDate: expense.purchaseDate,
    submittedAt: expense.submittedAt,
    category: expense.category,
    vendorName: expense.vendorName,
    submitterName: expense.submittedBy.name,
    submitterEmail: expense.submittedBy.email,
    paymentMethod: expense.reimbursement?.method ?? '',
    reimbursementDate: expense.reimbursement?.date ?? '',
    transactionReference: expense.reimbursement?.transactionReference ?? '',
  };
}

export function listItemFromProperties(
  fileId: string,
  props: Record<string, string> | undefined,
): ExpenseListItem | null {
  if (!props || props.fh !== 'expense' || !props.no || !isStatus(props.st)) return null;
  const amountPaise = Number(props.ap);
  const reimbursedPaise = Number(props.rp || 0);
  if (!Number.isSafeInteger(amountPaise) || !Number.isSafeInteger(reimbursedPaise)) return null;
  return {
    fileId,
    expenseNumber: props.no,
    amountPaise,
    reimbursedPaise,
    status: props.st,
    purpose: props.pu || '',
    billNumber: props.bn || '',
    purchaseDate: props.pd || '',
    submittedAt: props.sa || '',
    category: props.ca || '',
    vendorName: props.vn || '',
    submitterName: props.sn || '',
    submitterEmail: props.em || '',
    paymentMethod: props.pm || '',
    reimbursementDate: props.rd || '',
    transactionReference: props.tx || '',
  };
}
