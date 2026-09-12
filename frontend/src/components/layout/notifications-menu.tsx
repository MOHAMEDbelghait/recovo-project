"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck, ChevronDown, Download, ExternalLink } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { exportDailyDigest, getUnreadNotificationCount, listNotifications, markAllNotificationsAsRead, markNotificationAsRead, type DailyDigestExportFormat } from "@/lib/api/notifications";
import { useLocale } from "@/lib/i18n/locale-context";
import { useSession } from "@/lib/auth/session-context";
import type { MessageKey } from "@/lib/i18n/t";
import { cn } from "@/lib/utils";
import type { Notification, NotificationType } from "@/types/notification";

const NOTIFICATION_TYPE_KEYS: Record<NotificationType, MessageKey> = {
  RELANCE_STEP_ADVANCED: "notifications.typeLabels.relance" as MessageKey,
  UNASSIGNED_CREANCE_ADVANCED: "notifications.typeLabels.unassigned" as MessageKey,
  DAILY_ACTION_DIGEST: "notifications.typeLabels.dailyDigest" as MessageKey,
  PAYMENT_LIKELY_DETECTED: "notifications.typeLabels.payment" as MessageKey,
};

export const NotificationTypeBadge = ({ type }: { type: NotificationType }) => {
  const { t } = useLocale();
  return <Badge variant="secondary" className="h-fit text-xs font-medium">{t(NOTIFICATION_TYPE_KEYS[type])}</Badge>;
};

export const NotificationsMenu = () => {
  const { locale, t } = useLocale();
  const { user } = useSession();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [exporting, setExporting] = useState<DailyDigestExportFormat | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const notificationsKey = ["notifications", user?.id, "menu"] as const;
  const unreadKey = ["notifications", user?.id, "unread-count"] as const;
  const notifications = useQuery({ queryKey: notificationsKey, queryFn: () => listNotifications({ page: 1, limit: 8 }), enabled: Boolean(user), refetchInterval: 60_000 });
  const unread = useQuery({ queryKey: unreadKey, queryFn: getUnreadNotificationCount, enabled: Boolean(user), refetchInterval: 30_000 });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["notifications", user?.id] });
  };
  const readOne = useMutation({ mutationFn: markNotificationAsRead, onSuccess: refresh });
  const readAll = useMutation({ mutationFn: markAllNotificationsAsRead, onSuccess: refresh });
  const openNotification = (notification: Notification) => {
    if (!notification.isRead) readOne.mutate(notification.id);
    setExpandedId((current) => current === notification.id ? null : notification.id);
  };
  const downloadDigest = async (id: string, createdAt: string, format: DailyDigestExportFormat) => {
    setExporting(format);
    try {
      const result = await exportDailyDigest(id, format, createdAt);
      const url = URL.createObjectURL(result.blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = result.filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success(t("notifications.exportSuccess"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("notifications.exportFailed"));
    } finally {
      setExporting(null);
    }
  };
  const dateTime = (value: string) => new Intl.DateTimeFormat(locale === "fr" ? "fr-DZ" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
  const unreadCount = unread.data ?? 0;

  return <Popover><PopoverTrigger asChild><Button variant="outline" size="icon-lg" className="relative" aria-label={`${t("notifications.title")}. ${t("notifications.unread", { count: unreadCount })}`}>
    <Bell aria-hidden="true" className="size-4" />
    {unreadCount > 0 && <span aria-hidden="true" className="absolute -end-1.5 -top-1.5 flex min-w-4.5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-4.5 text-white">{unreadCount > 99 ? "99+" : unreadCount}</span>}
  </Button></PopoverTrigger><PopoverContent align="end" sideOffset={8} className="w-[min(24rem,calc(100vw-2rem))] gap-0 overflow-hidden p-0">
    <div className="flex items-center justify-between border-b px-4 py-3"><div><h2 className="font-semibold">{t("notifications.title")}</h2><p className="text-xs text-muted-foreground">{t("notifications.unread", { count: unreadCount })}</p></div>{unreadCount > 0 && <Button variant="ghost" size="sm" className="text-red-600" onClick={() => readAll.mutate()} disabled={readAll.isPending}><CheckCheck className="size-4" />{t("notifications.markAllRead")}</Button>}</div>
    <div className="max-h-[min(30rem,calc(100vh-8rem))] overflow-y-auto">
      {notifications.isLoading && <p className="p-6 text-center text-sm text-muted-foreground">{t("common.loading")}</p>}
      {notifications.isError && <p className="p-6 text-center text-sm text-destructive">{t("notifications.loadFailed")}</p>}
      {notifications.data?.items.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">{t("notifications.empty")}</p>}
      {notifications.data?.items.map((notification) => <div key={notification.id} className={cn("relative border-b transition-colors last:border-b-0 hover:bg-muted/60", !notification.isRead && "bg-red-50/60 dark:bg-red-950/15")}>
        {!notification.isRead && <span aria-hidden="true" className="absolute start-1.5 top-4 size-1.5 rounded-full bg-red-600" />}
        <button type="button" onClick={() => openNotification(notification)} aria-expanded={expandedId === notification.id} aria-controls={`notification-menu-details-${notification.id}`} className="block w-full cursor-pointer px-4 py-3 text-start outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
          <span className="flex items-start justify-between gap-3"><span className="flex flex-wrap items-center gap-2"><NotificationTypeBadge type={notification.type} /><span className="font-semibold leading-5">{notification.title}</span></span><ChevronDown aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform", expandedId === notification.id && "rotate-180 text-red-600")} /></span>
          <span className={cn("mt-1 block text-sm leading-5 text-muted-foreground", expandedId !== notification.id && "line-clamp-2")}>{notification.message}</span>
          <span className="mt-2 block text-xs text-muted-foreground">{dateTime(notification.createdAt)}</span>
        </button>
        {expandedId === notification.id && <div id={`notification-menu-details-${notification.id}`} className="flex flex-wrap gap-2 px-4 pb-3">{notification.relatedCreanceId && <Button variant="outline" size="sm" onClick={() => router.push(`/creances/${notification.relatedCreanceId}`)}><ExternalLink className="size-3.5" />{t("notifications.openCreance")}</Button>}{notification.type === "DAILY_ACTION_DIGEST" && <><Button variant="outline" size="sm" onClick={() => void downloadDigest(notification.id, notification.createdAt, "csv")} disabled={exporting !== null}><Download className="size-3.5" />{t("notifications.exportCsv")}</Button><Button variant="outline" size="sm" onClick={() => void downloadDigest(notification.id, notification.createdAt, "xlsx")} disabled={exporting !== null}><Download className="size-3.5" />{t("notifications.exportXlsx")}</Button></>}</div>}
      </div>)}
    </div>
    <div className="border-t p-2"><Button variant="ghost" className="w-full text-red-600" onClick={() => router.push("/notifications")}>{t("notifications.seeAll")}</Button></div>
  </PopoverContent></Popover>;
};
