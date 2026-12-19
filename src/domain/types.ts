export const EXPENSE_STATUSES = [
  'PENDING_REVIEW',
  'IN_REVIEW',
  'REIMBURSED',
  'REJECTED',
  'NEEDS_INFORMATION',
] as const;

export type ExpenseStatus = (typeof EXPENSE_STATUSES)[number];

export const PAYMENT_METHODS = [
  { id: 'CASH', label: 'Cash', reference: 'optional' },
  { id: 'UPI', label: 'UPI', reference: 'required' },
  { id: 'BANK_TRANSFER', label: 'Bank transfer', reference: 'required' },
  { id: 'CHEQUE', label: 'Cheque', reference: 'required' },
  { id: 'OTHER', label: 'Other', reference: 'optional' },
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number]['id'];

export type MemberRole = 'ADMIN' | 'FINANCE_HEAD' | 'ACCOUNTS' | 'USER';

export type AppRole = MemberRole | 'BLOCKED';

export type Member = {
  email: string;
  name: string;
  role: MemberRole;
  status: 'active' | 'inactive';
  addedAt: string;
  permissionId?: string;
};

export type InstituteFolders = {
  expenses: string;
  receipts: string;
  reports: string;
  notifications: string;
  audit: string;
};

export type InstituteConfig = {
  schemaVersion: 1;
  name: string;
  address: string;
  contactEmail: string;
  currency: 'INR';
  status: 'active' | 'inactive';
  createdAt: string;
  updatedAt: string;
  categories: string[];
  retainOriginals: boolean;
  logoFileId: string | null;
  folders: InstituteFolders;
  members: Member[];
};

export type AttachmentMeta = {
  driveFileId: string;
  originalFileName: string;
  storedFileName: string;
  mimeType: string;
  originalBytes: number;
  storedBytes: number;
  compressed: boolean;
  compressionNote: string;
  originalDriveFileId: string | null;
};

export type ExpenseMessage = {
  id: string;
  at: string;
  byEmail: string;
  byName: string;
  visibility: 'internal' | 'public';
  text: string;
};

export type HistoryEntry = {
  at: string;
  byEmail: string;
  byName: string;
  action: string;
  from: ExpenseStatus | null;
  to: ExpenseStatus;
  remarks: string;
};

export type Reimbursement = {
  byEmail: string;
  byName: string;
  amountPaise: number;
  date: string;
  method: PaymentMethod;
  transactionReference: string;
  remarks: string;
  recordedAt: string;
};

export type ExpenseRecord = {
  schemaVersion: 1;
  expenseNumber: string;
  instituteId: string;
  submittedBy: { email: string; name: string };
  amountPaise: number;
  purpose: string;
  billNumber: string;
  purchaseDate: string;
  vendorName: string;
  category: string;
  notes: string;
  status: ExpenseStatus;
  submittedAt: string;
  updatedAt: string;
  version: number;
  attachment: AttachmentMeta;
  review: {
    startedByEmail: string | null;
    startedByName: string | null;
    startedAt: string | null;
  };
  reimbursement: Reimbursement | null;
  messages: ExpenseMessage[];
  history: HistoryEntry[];
  resubmittedFrom: string | null;
};

export type ExpenseListItem = {
  fileId: string;
  expenseNumber: string;
  amountPaise: number;
  reimbursedPaise: number;
  status: ExpenseStatus;
  purpose: string;
  billNumber: string;
  purchaseDate: string;
  submittedAt: string;
  category: string;
  vendorName: string;
  submitterName: string;
  submitterEmail: string;
  paymentMethod: string;
  reimbursementDate: string;
  transactionReference: string;
};

export type Actor = {
  email: string;
  name: string;
  role: AppRole;
};

export type ActionRequest =
  | { type: 'start_review' }
  | { type: 'take_over' }
  | { type: 'release_review' }
  | { type: 'reject'; reason: string }
  | { type: 'request_info'; message: string }
  | { type: 'provide_info'; message: string }
  | { type: 'add_internal_note'; message: string }
  | {
      type: 'reimburse';
      amountPaise: number;
      date: string;
      method: PaymentMethod;
      transactionReference: string;
      remarks: string;
    };

export type ActionType = ActionRequest['type'];

export const DEFAULT_CATEGORIES = [
  'Travel',
  'Food',
  'Supplies',
  'Utilities',
  'Maintenance',
  'Events',
  'Medical',
  'Communication',
  'Other',
];

export const STATUS_LABEL: Record<ExpenseStatus, string> = {
  PENDING_REVIEW: 'Pending review',
  IN_REVIEW: 'In review',
  REIMBURSED: 'Reimbursed',
  REJECTED: 'Rejected',
  NEEDS_INFORMATION: 'Needs information',
};
