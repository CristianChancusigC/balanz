import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import {
  AdminCreateUserPayload,
  AdminResetPasswordPayload,
  AdminUpdateUserPayload,
  AdminUserListResponse,
  MessageResponse,
  UserProfile,
} from '../../core/models/user.model';

@Injectable({ providedIn: 'root' })
export class AdminUsersService {
  private readonly http = inject(HttpClient);

  listUsers(filters?: { is_active?: boolean | null; search?: string }): Observable<AdminUserListResponse> {
    let params = new HttpParams();
    if (filters?.is_active !== null && filters?.is_active !== undefined) {
      params = params.set('is_active', String(filters.is_active));
    }
    if (filters?.search && filters.search.trim()) {
      params = params.set('search', filters.search.trim());
    }
    return this.http.get<AdminUserListResponse>('/api/admin/users', { params });
  }

  createUser(payload: AdminCreateUserPayload): Observable<UserProfile> {
    return this.http.post<UserProfile>('/api/admin/users', payload);
  }

  updateUser(userId: string, payload: AdminUpdateUserPayload): Observable<UserProfile> {
    return this.http.patch<UserProfile>(`/api/admin/users/${userId}`, payload);
  }

  deleteUser(userId: string): Observable<void> {
    return this.http.delete<void>(`/api/admin/users/${userId}`);
  }

  resetPassword(userId: string, payload: AdminResetPasswordPayload): Observable<MessageResponse> {
    return this.http.post<MessageResponse>(`/api/admin/users/${userId}/reset-password`, payload);
  }
}
