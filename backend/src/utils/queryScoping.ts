import { UserRole } from "../entities/User.js";

export interface UserContext {
  userId: string;
  username: string;
  role: UserRole;
}

/**
 * Returns true when a role bypasses assignment gates used by default list
 * scopes and protected writes. Detail reads by id do not use this helper.
 */
export const shouldBypassAssignmentScope = (role: UserRole): boolean => {
  return role === UserRole.ADMIN;
};
