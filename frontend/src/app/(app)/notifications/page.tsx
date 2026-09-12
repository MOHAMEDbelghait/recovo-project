"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck, ChevronDown, Download, ExternalLink } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ListSkeleton } from "@/components/ui/loading-states";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PaginationControls } from "@/components/recovery/recovery-shared";
import { exportDailyDigest, listNotifications, markAllNotificationsAsRead, markNotificationAsRead, type DailyDigestExportFormat } from "@/lib/api/notifications";
import { NotificationTypeBadge } from "@/components/layout/notifications-menu";
import { useLocale } from "@/lib/i18n/locale-context";
import { useSession } from "@/lib/auth/session-context";
import { cn } from "@/lib/utils";

export default function NotificationsPage() {
  const { locale, t } = useLocale();
  const { user } = useSession();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [exporting, setExporting] = useState<DailyDigestExportFormat | null>(null);
  const queryKey = ["notifications", user?.id, "page", page, limit, unreadOnly] as const;
  const notifications = useQuery({ queryKey, queryFn: () => listNotifications({ page, limit, ...(unreadOnly ? { isRead: false } : {}) }), enabled: Boolean(user) });
  const refresh = () => { void queryClient.invalidateQueries({ queryKey: ["notifications", user?.id] }); };
  const readOne = useMutation({ mutationFn: markNotificationAsRead, onSuccess: refresh });
  const readAll = useMutation({ mutationFn: markAllNotificationsAsRead, onSuccess: refresh });
  const toggle = (id: string, isRead: boolean) => { setExpandedId((current) => current === id ? null : id); if (!isRead) readOne.mutate(id); };
  const dateTime = (value: string) => new Intl.DateTimeFormat(locale === "fr" ? "fr-DZ" : "en-GB", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
  const downloadDigest = async (id: string, createdAt: string, format: DailyDigestExportFormat) => {
    setExporting(format);
    try {
      const result = await exportDailyDigest(id, format, createdAt);
      const url = URL.createObjectURL(result.blob);
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = result.filename; document.body.appendChild(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url);
      toast.success(t("notifications.exportSuccess"));
    } catch (error) { toast.error(error instanceof Error ? error.message : t("notifications.exportFailed")); }
    finally { setExporting(null); }
  };
  const pagination = notifications.data?.pagination;

  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><h1 className="flex items-center gap-2 text-2xl font-bold"><Bell className="size-6 text-red-600" />{t("notifications.title")}</h1><p className="mt-1 text-sm text-muted-foreground">{t("notifications.subtitle")}</p></div><Button variant="outline" onClick={() => readAll.mutate()} disabled={readAll.isPending}><CheckCheck className="size-4" />{t("notifications.markAllRead")}</Button></div>
    <section className="overflow-hidden rounded-xl border bg-card shadow-sm">
      <div className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:items-center sm:justify-between"><div className="flex w-full rounded-full border bg-background p-1 sm:w-auto"><button type="button" aria-pressed={!unreadOnly} onClick={() => { setUnreadOnly(false); setPage(1); }} className={cn("min-h-9 flex-1 rounded-full px-4 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-none", !unreadOnly && "bg-red-600 text-white")}>{t("notifications.all")}</button><button type="button" aria-pressed={unreadOnly} onClick={() => { setUnreadOnly(true); setPage(1); }} className={cn("min-h-9 flex-1 rounded-full px-4 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-none", unreadOnly && "bg-red-600 text-white")}>{t("notifications.unreadOnly")}</button></div><Select value={String(limit)} onValueChange={(value) => { setLimit(Number(value)); setPage(1); }}><SelectTrigger aria-label={t("common.pageSize")} className="w-full sm:w-32"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="20">20</SelectItem><SelectItem value="50">50</SelectItem><SelectItem value="100">100</SelectItem></SelectContent></Select></div>
      {notifications.isLoading && <ListSkeleton rows={6} className="p-4" />}
      {notifications.isError && <div role="alert" className="p-4"><EmptyState bordered={false} icon={Bell} title={t("notifications.loadFailed")} /></div>}
      {notifications.data?.items.length === 0 && <EmptyState bordered={false} icon={Bell} className="py-10" title={t("notifications.empty")} />}
      <div className="divide-y">{notifications.data?.items.map((notification) => <div key={notification.id} className={cn("relative", !notification.isRead && "bg-red-50/50 dark:bg-red-950/15")}>
        {!notification.isRead && <span aria-hidden="true" className="absolute start-3 top-6 size-2 rounded-full bg-red-600" />}
        <button type="button" onClick={() => toggle(notification.id, notification.isRead)} aria-expanded={expandedId === notification.id} aria-controls={`notification-details-${notification.id}`} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-start gap-4 px-4 py-4 text-start outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-6 sm:py-5"><span><span className="flex flex-wrap items-center gap-2"><NotificationTypeBadge type={notification.type} /><strong className="block">{notification.title}</strong></span><span className={cn("mt-1 block text-sm leading-6 text-muted-foreground", expandedId !== notification.id && "line-clamp-1")}>{notification.message}</span><span className="mt-2 block text-xs text-muted-foreground">{dateTime(notification.createdAt)}</span></span><ChevronDown aria-hidden="true" className={cn("mt-1 size-5 text-muted-foreground transition-transform", expandedId === notification.id && "rotate-180 text-red-600")} /></button>
        {expandedId === notification.id && <div id={`notification-details-${notification.id}`} className="flex flex-wrap gap-2 border-t bg-muted/15 px-4 py-3 sm:px-6">{notification.relatedCreanceId && <Button asChild variant="outline" size="sm"><Link href={`/creances/${notification.relatedCreanceId}`}><ExternalLink className="size-3.5" />{t("notifications.openCreance")}</Link></Button>}{notification.type === "DAILY_ACTION_DIGEST" && <><Button variant="outline" size="sm" onClick={() => void downloadDigest(notification.id, notification.createdAt, "csv")} disabled={exporting !== null}><Download className="size-3.5" />{t("notifications.exportCsv")}</Button><Button variant="outline" size="sm" onClick={() => void downloadDigest(notification.id, notification.createdAt, "xlsx")} disabled={exporting !== null}><Download className="size-3.5" />{t("notifications.exportXlsx")}</Button></>}</div>}
      </div>)}</div>
      {pagination && pagination.totalPages > 1 && <div className="border-t p-4"><PaginationControls page={pagination.page} pageSize={limit} totalPages={pagination.totalPages} hasPrevious={pagination.hasPrevious} hasNext={pagination.hasNext} onPageChange={setPage} onPageSizeChange={(value) => { setLimit(value); setPage(1); }} /></div>}
    </section>
  </div>;
}
