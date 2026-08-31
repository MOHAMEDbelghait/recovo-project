export type NotificationType =
  | "RELANCE_STEP_ADVANCED"
  | "UNASSIGNED_CREANCE_ADVANCED"
  | "DAILY_ACTION_DIGEST"
  | "PAYMENT_LIKELY_DETECTED";

export interface Notification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  relatedCreanceId: string | null;
  relatedCreanceIds: string[] | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}
