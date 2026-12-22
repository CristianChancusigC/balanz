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

export type PaymentMethod = 'cash' | 'transfer' | 'other' | 'offset';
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
  offset_id?: string | null;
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
  can_edit_expense?: boolean;
  can_edit_amount?: boolean;
  available_to_propose: string;
  can_submit_payment: boolean;
  is_guest_external_payment_mode: boolean;
  payments: PaymentSummary[];
}

export interface DebtListResponse {
  items: DebtItem[];
  total: number;
}

export interface PersonBalanceSummary {
  person_key: string;
  display_name: string;
  is_guest_unlinked: boolean;
  owed_to_me: string;
  i_owe: string;
  net_balance: string;
  open_debts_count: number;
}

export interface DashboardResponse {
  currency: string;
  owed_to_me_total: string;
  i_owe_total: string;
  net_balance: string;
  pending_confirmations_count: number;
  pending_offsets_count?: number;
  open_debts_count: number;
  recent_debts: DebtItem[];
  people_balances?: PersonBalanceSummary[];
}

export interface MonthlySpendingItem {
  month: string;
  personal_share: string;
  paid_amount: string;
  expenses_count: number;
}

export interface TopCounterpartyItem {
  person_key: string;
  display_name: string;
  is_guest_unlinked: boolean;
  interactions_count: number;
  open_owed_to_me: string;
  open_i_owe: string;
}

export interface PersonalStatsResponse {
  currency: string;
  date_from: string | null;
  date_to: string | null;
  owed_to_me_total: string;
  i_owe_total: string;
  net_balance: string;
  confirmed_payments_received: string;
  confirmed_payments_sent: string;
  confirmed_payments_total: string;
  pending_payments_count: number;
  total_paid_amount: string;
  total_personal_share: string;
  group_outings_count: number;
  individual_expenses_count: number;
  monthly_spending: MonthlySpendingItem[];
  top_counterparties: TopCounterpartyItem[];
  people_balances: PersonBalanceSummary[];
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
  page?: number;
  page_size?: number;
  total_pages?: number;
  has_next?: boolean;
  has_prev?: boolean;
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

export interface UpdateExpensePayload {
  title?: string;
  description?: string | null;
  amount?: string;
  expense_date?: string;
  swap_payer?: boolean;
}

export interface UpdateExpenseResponse {
  id: string;
  title: string;
  description: string | null;
  total_amount: string;
  expense_date: string;
  updated_at: string;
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

export interface CreateBulkPaymentPayload {
  counterparty_kind: 'user' | 'guest';
  counterparty_id: string;
  direction?: 'i_owe' | 'owed_to_me';
  payment_method: 'cash' | 'transfer' | 'other';
  amount?: string | null;
  note?: string | null;
  debt_ids?: string[] | null;
}

export interface BulkPaymentAllocatedItem {
  debt_id: string;
  expense_title: string;
  payment_id: string;
  amount: string;
  debt_status: DebtStatus;
}

export interface BulkPaymentResponse {
  total_amount: string;
  currency: string;
  payments_count: number;
  settled_debts_count: number;
  status: PaymentStatus;
  items: BulkPaymentAllocatedItem[];
}

export interface BulkConfirmPaymentsResponse {
  confirmed_count: number;
  settled_debts_count: number;
  total_amount: string;
  currency: string;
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

export type SplitMode = 'equal' | 'custom' | 'percentage';

export interface GroupParticipantInput {
  kind: 'user' | 'guest';
  id: string;
  paid_amount: string;
  share_amount?: string | null;
  share_percentage?: string | null;
}

export interface CreateGroupExpensePayload {
  title: string;
  description?: string | null;
  currency?: string;
  expense_date: string;
  split_mode: SplitMode;
  participants: GroupParticipantInput[];
}

export interface GroupParticipantBreakdown {
  participant_id: string | null;
  kind: 'user' | 'guest';
  user_id: string | null;
  guest_id: string | null;
  display_name: string;
  current_display_name: string;
  is_guest_unlinked: boolean;
  paid_amount: string;
  share_amount: string;
  balance: string;
}

export interface GroupTransferPreview {
  debtor_display_name: string;
  creditor_display_name: string;
  debtor_kind: 'user' | 'guest';
  creditor_kind: 'user' | 'guest';
  amount: string;
}

export interface GroupExpensePreviewResponse {
  total_amount: string;
  currency: string;
  split_mode: SplitMode;
  participants: GroupParticipantBreakdown[];
  transfers: GroupTransferPreview[];
}

export interface GroupOutingDebtItem {
  id: string;
  debtor_display_name: string;
  creditor_display_name: string;
  debtor_is_guest_unlinked: boolean;
  creditor_is_guest_unlinked: boolean;
  original_amount: string;
  confirmed_paid: string;
  pending_amount: string;
  remaining_amount: string;
  status: DebtStatus;
  is_involving_me: boolean;
  my_direction: DebtDirection | null;
}

export interface GroupOutingSummary {
  id: string;
  title: string;
  description: string | null;
  total_amount: string;
  currency: string;
  expense_date: string;
  status: 'draft' | 'posted' | 'cancelled';
  created_by: string;
  participant_count: number;
  debts_count: number;
  open_debts_count: number;
  my_paid_amount: string;
  my_share_amount: string;
  my_balance: string;
  created_at: string;
}

export interface GroupOutingListResponse {
  items: GroupOutingSummary[];
  total: number;
}

export interface GroupOutingDetail {
  id: string;
  title: string;
  description: string | null;
  total_amount: string;
  currency: string;
  expense_date: string;
  status: 'draft' | 'posted' | 'cancelled';
  created_by: string;
  cancelled_at: string | null;
  can_cancel_expense: boolean;
  can_edit_expense?: boolean;
  participants: GroupParticipantBreakdown[];
  debts: GroupOutingDebtItem[];
  created_at: string;
}

export type OffsetStatus = 'pending' | 'confirmed' | 'rejected' | 'cancelled';

export interface OffsetCandidateDebt {
  debt_id: string;
  expense_id: string;
  expense_title: string;
  expense_date: string;
  original_amount: string;
  remaining_amount: string;
  available_amount: string;
}

export interface OffsetCandidateSummary {
  counterparty_kind: 'user' | 'guest';
  counterparty_id: string;
  display_name: string;
  is_guest_unlinked: boolean;
  currency: string;
  owed_to_me_available: string;
  i_owe_available: string;
  max_offset_amount: string;
  owed_to_me_debts: OffsetCandidateDebt[];
  i_owe_debts: OffsetCandidateDebt[];
}

export interface OffsetCandidateListResponse {
  items: OffsetCandidateSummary[];
  total: number;
}

export interface OffsetPreviewRequest {
  counterparty_kind: 'user' | 'guest';
  counterparty_id: string;
  owed_to_me_debt_ids?: string[] | null;
  i_owe_debt_ids?: string[] | null;
}

export interface CreateOffsetRequest extends OffsetPreviewRequest {
  note?: string | null;
}

export interface OffsetDebtAllocation {
  debt_id: string;
  expense_id: string;
  expense_title: string;
  expense_date: string;
  remaining_before: string;
  offset_amount: string;
  remaining_after: string;
  will_settle: boolean;
}

export interface OffsetBalancePair {
  owed_to_me: string;
  i_owe: string;
}

export interface OffsetPreviewResponse {
  counterparty_kind: 'user' | 'guest';
  counterparty_id: string;
  counterparty_display_name: string;
  is_guest_unlinked: boolean;
  requires_confirmation: boolean;
  currency: string;
  offset_amount: string;
  owed_to_me_allocations: OffsetDebtAllocation[];
  i_owe_allocations: OffsetDebtAllocation[];
  summary_before: OffsetBalancePair;
  summary_after: OffsetBalancePair;
}

export interface OffsetPaymentItem {
  payment_id: string;
  debt_id: string;
  expense_id: string;
  expense_title: string;
  expense_date: string;
  direction: DebtDirection;
  amount: string;
  debt_original_amount: string;
  debt_remaining_amount: string;
  debt_status: string;
  note: string | null;
}

export interface OffsetDetail {
  id: string;
  status: OffsetStatus;
  currency: string;
  total_amount: string;
  proposer_user_id: string;
  proposer_name: string;
  counterparty_display_name: string;
  is_guest_unlinked: boolean;
  is_proposer: boolean;
  can_confirm: boolean;
  can_reject: boolean;
  can_cancel: boolean;
  note: string | null;
  rejection_note: string | null;
  created_at: string;
  resolved_at: string | null;
  owed_to_me_items: OffsetPaymentItem[];
  i_owe_items: OffsetPaymentItem[];
  summary_before?: OffsetBalancePair | null;
  summary_after?: OffsetBalancePair | null;
}

export interface OffsetListResponse {
  items: OffsetDetail[];
  total: number;
}

export type RecurringFrequency = 'weekly' | 'biweekly' | 'monthly' | 'custom';

export interface RecurringParticipantTemplate {
  kind: 'user' | 'guest';
  id: string;
  paid_amount: string;
  share_amount?: string | null;
  share_percentage?: string | null;
}

export interface RecurringTemplateData {
  amount?: string | null;
  counterparty_type?: 'user' | 'guest' | null;
  counterparty_id?: string | null;
  payer?: 'me' | 'counterparty' | null;
  total_bill?: string | null;
  payment_mode?: 'single' | 'multiple' | null;
  single_payer_kind?: 'user' | 'guest' | null;
  single_payer_id?: string | null;
  split_mode?: SplitMode | null;
  participants?: RecurringParticipantTemplate[] | null;
}

export interface RecurringTemplateItem {
  id: string;
  title: string;
  description: string | null;
  expense_type: 'individual' | 'group';
  currency: string;
  frequency: RecurringFrequency;
  next_due_date: string | null;
  is_active: boolean;
  template_data: RecurringTemplateData;
  last_used_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface RecurringTemplateListResponse {
  items: RecurringTemplateItem[];
  total: number;
}

export interface CreateRecurringTemplatePayload {
  title: string;
  description?: string | null;
  expense_type: 'individual' | 'group';
  currency?: string;
  frequency: RecurringFrequency;
  next_due_date?: string | null;
  template_data: RecurringTemplateData;
}

export interface UpdateRecurringTemplatePayload {
  title?: string;
  description?: string | null;
  frequency?: RecurringFrequency;
  next_due_date?: string | null;
  is_active?: boolean;
  template_data?: RecurringTemplateData;
}
