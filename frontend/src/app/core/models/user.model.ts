export type UserRole = 'admin' | 'manager' | 'member';

export interface UserProfile {
  id: string;
  email: string;
  username: string;
  display_name: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
}

export interface LoginPayload {
  identifier: string;
  password: string;
}

export interface ChangePasswordPayload {
  current_password: string;
  new_password: string;
}

export interface UpdateOwnProfilePayload {
  display_name?: string;
  username?: string;
}

export interface MessageResponse {
  detail: string;
}

export interface AdminUserListResponse {
  items: UserProfile[];
  total: number;
}

export interface AdminCreateUserPayload {
  email: string;
  username: string;
  display_name: string;
  password: string;
  role: UserRole;
}

export interface AdminUpdateUserPayload {
  email?: string;
  display_name?: string;
  username?: string;
  role?: UserRole;
  is_active?: boolean;
}

export interface AdminResetPasswordPayload {
  new_password: string;
}
