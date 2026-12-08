export interface UserDirectoryItem {
  id: string;
  username: string;
  display_name: string;
}

export interface UserDirectoryResponse {
  items: UserDirectoryItem[];
  total: number;
}

export interface GuestItem {
  id: string;
  display_name: string;
  created_by: string;
  linked_user_id: string | null;
  linked_user_username: string | null;
  linked_user_display_name: string | null;
  linked_at: string | null;
  created_at: string;
}

export interface GuestListResponse {
  items: GuestItem[];
  total: number;
}

export interface CounterpartySummary {
  participant_id: string;
  kind: 'user' | 'guest';
  user_id: string | null;
  guest_id: string | null;
  display_name: string;
  current_display_name: string;
  is_guest_unlinked: boolean;
}

export type PaymentMethod = 'cash' | 'transfer' | 'other';
export type PaymentStatus = 'pending' | 'confirmed' | 'rejected';

export interface PaymentSummary {
  id: string;
  amount: string;
  payment_method: PaymentMethod;
  note: string | null;
  status: PaymentStatus;
  submitted_by: string;
  submitted_by_name?: string | null;
  created_at: string;
  confirmed_by: string | null;
  confirmed_by_name?: string | null;
  confirmed_at: string | null;
  rejection_note: string | null;
}

export type DebtDirection = 'owed_to_me' | 'i_owe';
export type DebtStatus = 'open' | 'settled' | 'cancelled';
export type HistoryStatus = DebtStatus | PaymentStatus;

export interface DebtItem {
  id: string;
  expense_id: string;
  expense_title: string;
  expense_type: 'individual' | 'group';
  expense_date: string;
  currency: string;
  direction: DebtDirection;
  counterparty: CounterpartySummary;
  original_amount: string;
  confirmed_paid: string;
  pending_amount: string;
  remaining_amount: string;
  status: DebtStatus;
  can_cancel_expense: boolean;
  created_at: string;
  settled_at: string | null;
}

export interface DebtDetail extends DebtItem {
  expense_description: string | null;
  created_by: string;
  cancelled_at: string | null;
  available_to_propose: string;
  can_submit_payment: boolean;
  is_guest_external_payment_mode: boolean;
  payments: PaymentSummary[];
}

export interface DebtListResponse {
  items: DebtItem[];
  total: number;
}

export interface DashboardResponse {
  currency: string;
  owed_to_me_total: string;
  i_owe_total: string;
  net_balance: string;
  pending_confirmations_count: number;
  open_debts_count: number;
  recent_debts: DebtItem[];
}

export interface HistoryItem {
  event_type: 'debt' | 'payment';
  debt_id: string;
  expense_id: string;
  payment_id?: string | null;
  expense_type: 'individual' | 'group';
  title: string;
  event_date: string;
  currency: string;
  direction: DebtDirection;
  counterparty: CounterpartySummary;
  original_amount: string;
  confirmed_paid: string;
  pending_amount: string;
  remaining_amount: string;
  payment_method?: PaymentMethod | null;
  note?: string | null;
  rejection_note?: string | null;
  status: HistoryStatus;
  created_at: string;
}

export interface HistoryListResponse {
  items: HistoryItem[];
  total: number;
}

export interface CreateIndividualExpensePayload {
  title: string;
  description?: string | null;
  amount: string;
  currency?: string;
  expense_date: string;
  counterparty_type: 'user' | 'guest';
  counterparty_id: string;
  payer: 'me' | 'counterparty';
}

export interface ExpenseMutationResponse {
  expense_id: string;
  status: string;
  debt: DebtItem;
}

export interface CreatePaymentPayload {
  amount: string;
  payment_method: PaymentMethod;
  note?: string | null;
}

export interface RejectPaymentPayload {
  rejection_note?: string | null;
}

export interface PaymentMutationResponse {
  payment: PaymentSummary;
  debt: DebtDetail;
}

export interface PendingConfirmationItem {
  payment_id: string;
  debt_id: string;
  expense_id: string;
  expense_title: string;
  currency: string;
  amount: string;
  payment_method: PaymentMethod;
  note: string | null;
  submitted_by: string;
  submitted_by_name: string;
  debtor_name: string;
  debt_original_amount: string;
  debt_remaining_amount: string;
  created_at: string;
}

export interface PendingConfirmationListResponse {
  items: PendingConfirmationItem[];
  total: number;
}
