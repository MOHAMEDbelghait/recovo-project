"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck, Download } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { exportDailyDigest, getUnreadNotificationCount, listNotifications, markAllNotificationsAsRead, markNotificationAsRead, type DailyDigestExportFormat } from "@/lib/api/notifications";
import { useLocale } from "@/lib/i18n/locale-context";
import { cn } from "@/lib/utils";
import type { Notification } from "@/types/notification";

const notificationsKey = ["notifications"] as const;
const unreadKey = ["notifications", "unread-count"] as const;

export const NotificationsMenu = () => {
  const { locale, t } = useLocale();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [exporting, setExporting] = useState<DailyDigestExportFormat | null>(null);
  const notifications = useQuery({ queryKey: notificationsKey, queryFn: listNotifications, refetchInterval: 60_000 });
  const unread = useQuery({ queryKey: unreadKey, queryFn: getUnreadNotificationCount, refetchInterval: 30_000 });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: notificationsKey });
    void queryClient.invalidateQueries({ queryKey: unreadKey });
  };
  const readOne = useMutation({ mutationFn: markNotificationAsRead, onSuccess: refresh });
  const readAll = useMutation({ mutationFn: markAllNotificationsAsRead, onSuccess: refresh });
  const openNotification = (notification: Notification) => {
    if (!notification.isRead) readOne.mutate(notification.id);
    if (notification.relatedCreanceId) router.push(`/creances/${notification.relatedCreanceId}`);
  };
  const downloadDigest = async (format: DailyDigestExportFormat) => {
    setExporting(format);
    try {
      const result = await exportDailyDigest(format);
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

  return <Popover><PopoverTrigger asChild><Button variant="outline" size="icon" className="relative" aria-label={t("notifications.title")}>
    <Bell className="size-4" />
    {unreadCount > 0 && <span className="absolute -end-1.5 -top-1.5 flex min-w-4.5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-4.5 text-white">{unreadCount > 99 ? "99+" : unreadCount}</span>}
  </Button></PopoverTrigger><PopoverContent align="end" sideOffset={8} className="w-[min(24rem,calc(100vw-2rem))] gap-0 overflow-hidden p-0">
    <div className="flex items-center justify-between border-b px-4 py-3"><div><h2 className="font-semibold">{t("notifications.title")}</h2><p className="text-xs text-muted-foreground">{t("notifications.unread", { count: unreadCount })}</p></div>{unreadCount > 0 && <Button variant="ghost" size="sm" className="text-red-600" onClick={() => readAll.mutate()} disabled={readAll.isPending}><CheckCheck className="size-4" />{t("notifications.markAllRead")}</Button>}</div>
    <div className="max-h-[min(30rem,calc(100vh-8rem))] overflow-y-auto">
      {notifications.isLoading && <p className="p-6 text-center text-sm text-muted-foreground">{t("common.loading")}</p>}
      {notifications.isError && <p className="p-6 text-center text-sm text-destructive">{t("notifications.loadFailed")}</p>}
      {notifications.data?.items.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">{t("notifications.empty")}</p>}
      {notifications.data?.items.map((notification) => <div key={notification.id} className={cn("relative border-b transition-colors last:border-b-0 hover:bg-muted/60", !notification.isRead && "bg-red-50/60 dark:bg-red-950/15")}>
        {!notification.isRead && <span className="absolute start-1.5 top-4 size-1.5 rounded-full bg-red-600" />}
        <button type="button" onClick={() => openNotification(notification)} className={cn("block w-full px-4 py-3 text-start", notification.relatedCreanceId || !notification.isRead ? "cursor-pointer" : "cursor-default")}>
          <span className="block font-semibold leading-5">{notification.title}</span>
          <span className="mt-1 block text-sm leading-5 text-muted-foreground">{notification.message}</span>
          <span className="mt-2 block text-xs text-muted-foreground">{dateTime(notification.createdAt)}</span>
        </button>
        {notification.type === "DAILY_ACTION_DIGEST" && <div className="flex gap-2 px-4 pb-3"><Button variant="outline" size="sm" onClick={() => void downloadDigest("csv")} disabled={exporting !== null}><Download className="size-3.5" />{t("notifications.exportCsv")}</Button><Button variant="outline" size="sm" onClick={() => void downloadDigest("xlsx")} disabled={exporting !== null}><Download className="size-3.5" />{t("notifications.exportXlsx")}</Button></div>}
      </div>)}
    </div>
  </PopoverContent></Popover>;
};
