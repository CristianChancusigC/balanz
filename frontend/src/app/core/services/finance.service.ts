import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import {
  BulkConfirmPaymentsResponse,
  BulkPaymentResponse,
  CreateBulkPaymentPayload,
  CreateGroupExpensePayload,
  CreateIndividualExpensePayload,
  CreateOffsetRequest,
  CreatePaymentPayload,
  CreateRecurringTemplatePayload,
  DashboardResponse,
  DebtDetail,
  DebtDirection,
  DebtListResponse,
  ExpenseMutationResponse,
  GroupExpensePreviewResponse,
  GroupOutingDetail,
  GroupOutingListResponse,
  GuestItem,
  GuestListResponse,
  HistoryListResponse,
  HistoryStatus,
  OffsetCandidateListResponse,
  OffsetDetail,
  OffsetListResponse,
  OffsetPreviewRequest,
  OffsetPreviewResponse,
  OffsetStatus,
  PaymentMutationResponse,
  PendingConfirmationListResponse,
  PersonalStatsResponse,
  RecurringTemplateItem,
  RecurringTemplateListResponse,
  RejectPaymentPayload,
  UpdateExpensePayload,
  UpdateExpenseResponse,
  UpdateRecurringTemplatePayload,
  UserDirectoryResponse,
} from '../models/finance.model';
import { MessageResponse } from '../models/user.model';

@Injectable({ providedIn: 'root' })
export class FinanceService {
  private readonly http = inject(HttpClient);

  getDashboard(): Observable<DashboardResponse> {
    return this.http.get<DashboardResponse>('/api/dashboard');
  }

  getUserDirectory(search?: string): Observable<UserDirectoryResponse> {
    let params = new HttpParams();
    if (search && search.trim()) {
      params = params.set('search', search.trim());
    }
    return this.http.get<UserDirectoryResponse>('/api/users/directory', { params });
  }

  getGuests(filters?: { linked?: boolean | null; search?: string }): Observable<GuestListResponse> {
    let params = new HttpParams();
    if (filters?.linked !== null && filters?.linked !== undefined) {
      params = params.set('linked', String(filters.linked));
    }
    if (filters?.search && filters.search.trim()) {
      params = params.set('search', filters.search.trim());
    }
    return this.http.get<GuestListResponse>('/api/guests', { params });
  }

  createGuest(displayName: string): Observable<GuestItem> {
    return this.http.post<GuestItem>('/api/guests', { display_name: displayName });
  }

  linkGuest(guestId: string, userId: string): Observable<GuestItem> {
    return this.http.post<GuestItem>(`/api/admin/guests/${guestId}/link`, { user_id: userId });
  }

  createIndividualExpense(
    payload: CreateIndividualExpensePayload,
  ): Observable<ExpenseMutationResponse> {
    return this.http.post<ExpenseMutationResponse>('/api/expenses/individual', payload);
  }

  previewGroupExpense(
    payload: CreateGroupExpensePayload,
  ): Observable<GroupExpensePreviewResponse> {
    return this.http.post<GroupExpensePreviewResponse>('/api/expenses/group/preview', payload);
  }

  createGroupExpense(payload: CreateGroupExpensePayload): Observable<GroupOutingDetail> {
    return this.http.post<GroupOutingDetail>('/api/expenses/group', payload);
  }

  getGroupOutings(): Observable<GroupOutingListResponse> {
    return this.http.get<GroupOutingListResponse>('/api/expenses/group');
  }

  getGroupOutingDetail(expenseId: string): Observable<GroupOutingDetail> {
    return this.http.get<GroupOutingDetail>(`/api/expenses/group/${expenseId}`);
  }

  updateExpense(
    expenseId: string,
    payload: UpdateExpensePayload,
  ): Observable<UpdateExpenseResponse> {
    return this.http.patch<UpdateExpenseResponse>(`/api/expenses/${expenseId}`, payload);
  }

  cancelExpense(expenseId: string): Observable<MessageResponse> {
    return this.http.post<MessageResponse>(`/api/expenses/${expenseId}/cancel`, {});
  }

  getDebts(filters?: {
    direction?: 'owed_to_me' | 'i_owe' | null;
    status?: 'open' | 'settled' | 'cancelled' | null;
    search?: string;
  }): Observable<DebtListResponse> {
    let params = new HttpParams();
    if (filters?.direction) {
      params = params.set('direction', filters.direction);
    }
    if (filters?.status) {
      params = params.set('status', filters.status);
    }
    if (filters?.search && filters.search.trim()) {
      params = params.set('search', filters.search.trim());
    }
    return this.http.get<DebtListResponse>('/api/debts', { params });
  }

  getDebtDetail(debtId: string): Observable<DebtDetail> {
    return this.http.get<DebtDetail>(`/api/debts/${debtId}`);
  }

  submitPayment(debtId: string, payload: CreatePaymentPayload): Observable<PaymentMutationResponse> {
    return this.http.post<PaymentMutationResponse>(`/api/debts/${debtId}/payments`, payload);
  }

  confirmPayment(paymentId: string): Observable<PaymentMutationResponse> {
    return this.http.post<PaymentMutationResponse>(`/api/payments/${paymentId}/confirm`, {});
  }

  rejectPayment(
    paymentId: string,
    payload: RejectPaymentPayload = {},
  ): Observable<PaymentMutationResponse> {
    return this.http.post<PaymentMutationResponse>(`/api/payments/${paymentId}/reject`, payload);
  }

  getPendingConfirmations(): Observable<PendingConfirmationListResponse> {
    return this.http.get<PendingConfirmationListResponse>('/api/payments/pending-confirmations');
  }

  submitBulkPayment(payload: CreateBulkPaymentPayload): Observable<BulkPaymentResponse> {
    return this.http.post<BulkPaymentResponse>('/api/payments/bulk', payload);
  }

  confirmBulkPayments(paymentIds: string[]): Observable<BulkConfirmPaymentsResponse> {
    return this.http.post<BulkConfirmPaymentsResponse>('/api/payments/confirm-bulk', {
      payment_ids: paymentIds,
    });
  }

  getHistory(filters?: {
    category?: 'all' | 'individual' | 'group';
    direction?: DebtDirection | null;
    status?: HistoryStatus | null;
    person?: string;
    date_from?: string;
    date_to?: string;
    page?: number;
    page_size?: number;
  }): Observable<HistoryListResponse> {
    let params = new HttpParams();
    if (filters?.category) {
      params = params.set('category', filters.category);
    }
    if (filters?.direction) {
      params = params.set('direction', filters.direction);
    }
    if (filters?.status) {
      params = params.set('status', filters.status);
    }
    if (filters?.person && filters.person.trim()) {
      params = params.set('person', filters.person.trim());
    }
    if (filters?.date_from) {
      params = params.set('date_from', filters.date_from);
    }
    if (filters?.date_to) {
      params = params.set('date_to', filters.date_to);
    }
    if (filters?.page) {
      params = params.set('page', String(filters.page));
    }
    if (filters?.page_size) {
      params = params.set('page_size', String(filters.page_size));
    }
    return this.http.get<HistoryListResponse>('/api/history', { params });
  }

  getStats(filters?: { date_from?: string; date_to?: string }): Observable<PersonalStatsResponse> {
    let params = new HttpParams();
    if (filters?.date_from) {
      params = params.set('date_from', filters.date_from);
    }
    if (filters?.date_to) {
      params = params.set('date_to', filters.date_to);
    }
    return this.http.get<PersonalStatsResponse>('/api/stats', { params });
  }

  getOffsetCandidates(filters?: {
    counterparty_kind?: 'user' | 'guest';
    counterparty_id?: string;
  }): Observable<OffsetCandidateListResponse> {
    let params = new HttpParams();
    if (filters?.counterparty_kind) {
      params = params.set('counterparty_kind', filters.counterparty_kind);
    }
    if (filters?.counterparty_id) {
      params = params.set('counterparty_id', filters.counterparty_id);
    }
    return this.http.get<OffsetCandidateListResponse>('/api/offsets/candidates', { params });
  }

  previewOffset(payload: OffsetPreviewRequest): Observable<OffsetPreviewResponse> {
    return this.http.post<OffsetPreviewResponse>('/api/offsets/preview', payload);
  }

  createOffset(payload: CreateOffsetRequest): Observable<OffsetDetail> {
    return this.http.post<OffsetDetail>('/api/offsets', payload);
  }

  getPendingOffsets(): Observable<OffsetListResponse> {
    return this.http.get<OffsetListResponse>('/api/offsets/pending-confirmations');
  }

  getOffsets(status?: OffsetStatus | null): Observable<OffsetListResponse> {
    let params = new HttpParams();
    if (status) {
      params = params.set('status', status);
    }
    return this.http.get<OffsetListResponse>('/api/offsets', { params });
  }

  confirmOffset(offsetId: string): Observable<OffsetDetail> {
    return this.http.post<OffsetDetail>(`/api/offsets/${offsetId}/confirm`, {});
  }

  rejectOffset(offsetId: string, rejectionNote?: string | null): Observable<OffsetDetail> {
    return this.http.post<OffsetDetail>(`/api/offsets/${offsetId}/reject`, {
      rejection_note: rejectionNote ?? null,
    });
  }

  cancelOffset(offsetId: string): Observable<OffsetDetail> {
    return this.http.post<OffsetDetail>(`/api/offsets/${offsetId}/cancel`, {});
  }

  getRecurringTemplates(): Observable<RecurringTemplateListResponse> {
    return this.http.get<RecurringTemplateListResponse>('/api/recurring');
  }

  getRecurringTemplate(templateId: string): Observable<RecurringTemplateItem> {
    return this.http.get<RecurringTemplateItem>(`/api/recurring/${templateId}`);
  }

  createRecurringTemplate(
    payload: CreateRecurringTemplatePayload,
  ): Observable<RecurringTemplateItem> {
    return this.http.post<RecurringTemplateItem>('/api/recurring', payload);
  }

  updateRecurringTemplate(
    templateId: string,
    payload: UpdateRecurringTemplatePayload,
  ): Observable<RecurringTemplateItem> {
    return this.http.patch<RecurringTemplateItem>(`/api/recurring/${templateId}`, payload);
  }

  deleteRecurringTemplate(templateId: string): Observable<void> {
    return this.http.delete<void>(`/api/recurring/${templateId}`);
  }

  markRecurringTemplateUsed(templateId: string): Observable<RecurringTemplateItem> {
    return this.http.post<RecurringTemplateItem>(`/api/recurring/${templateId}/mark-used`, {});
  }
}
