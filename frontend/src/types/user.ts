/** Mirrors backend/src/entities/User.ts UserRole exactly — never rename these values. */
export enum UserRole {
  ADMIN = "ADMIN",
  SUPER_USER = "SUPER_USER",
  USER = "USER",
}

export interface User {
  id: string;
  username: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

/** The session snapshot cached client-side (see lib/auth/session.ts) — no isActive, matches the login response. */
export interface SessionUser {
  id: string;
  username: string;
  role: UserRole;
}
