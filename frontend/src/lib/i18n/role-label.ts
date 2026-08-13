import type { MessageKey } from "@/lib/i18n/t";
import type { UserRole } from "@/types/user";

/** `t(roleKey(role))` — small typed indirection so call sites don't each need an `as MessageKey` cast. */
export const roleKey = (role: UserRole): MessageKey => `roles.${role}` as MessageKey;

/** Same idea for CreanceStatus values (PENDING, IN_PROGRESS, ...) shown as badges/select options. */
export const statusKey = (status: string): MessageKey => `status.${status}` as MessageKey;
