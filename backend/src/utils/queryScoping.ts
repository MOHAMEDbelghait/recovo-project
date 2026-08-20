import { UserRole } from "../entities/User.js";

export interface UserContext {
  userId: string;
  username: string;
  role: UserRole;
}

/**
 * Returns true if the requesting user's role bypasses assignment-based
 * read scoping (ADMIN), granting visibility to all items. USER role returns
 * false, restricting reads to items assigned to the user.
 */
export const shouldBypassAssignmentScope = (role: UserRole): boolean => {
  return role === UserRole.ADMIN;
};
