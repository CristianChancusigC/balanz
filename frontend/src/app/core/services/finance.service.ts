import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import {
  CreateGroupExpensePayload,
  CreateIndividualExpensePayload,
  CreatePaymentPayload,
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
  PaymentMutationResponse,
  PendingConfirmationListResponse,
  PersonalStatsResponse,
  RejectPaymentPayload,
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

  getHistory(filters?: {
    category?: 'all' | 'individual' | 'group';
    direction?: DebtDirection | null;
    status?: HistoryStatus | null;
    person?: string;
    date_from?: string;
    date_to?: string;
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
}
