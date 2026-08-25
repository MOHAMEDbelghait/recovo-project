"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowRight, CalendarDays, ChartColumn, ChartLine, ChartPie, ChevronRight, MapPin, TriangleAlert, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { useLocale } from "@/lib/i18n/locale-context";
import { listUsers } from "@/lib/api/users";
import { useSession } from "@/lib/auth/session-context";
import { ALGERIA_WILAYAS } from "@/lib/wilayas";
import { cn } from "@/lib/utils";
import { UserRole } from "@/types/user";
import { DASHBOARD_KPIS, DASHBOARD_RECENT_ACTIVITY, DASHBOARD_RECOVERY_TREND, DASHBOARD_STATUS_DISTRIBUTION, DASHBOARD_TODAY_ACTIONS, DASHBOARD_UPCOMING_PROMISES } from "@/lib/mock-dashboard-data";

const periods = ["today", "week", "month", "quarter", "year", "custom"] as const;
const tones = { red: "border-red-200 text-red-600", green: "border-emerald-200 text-emerald-600", blue: "border-blue-200 text-blue-600", amber: "border-amber-200 text-amber-600", slate: "border-slate-200 text-slate-600" } as const;
const activityBadgeTones = {
  PROMISED: "border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300",
  AUTOMATIC: "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300",
  REMINDER: "border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/30 dark:text-blue-300",
  ATTENTION: "border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/30 dark:text-red-300",
  LEGAL: "border-slate-300 bg-slate-100 text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100",
} as const;
const filterTrigger = "h-10 rounded-full border bg-card px-4 shadow-none";
const chartTypeOptions = [
  { value: "chart", icon: ChartLine },
  { value: "bars", icon: ChartColumn },
  { value: "pie", icon: ChartPie },
] as const;
const chartModes = {
  financial: [
    { key: "ongoing", color: "#94a3b8", dashed: true },
    { key: "recovered", color: "#10b981" },
    { key: "promised", color: "#f59e0b" },
  ],
  workload: [
    { key: "newCases", color: "#3b82f6" },
    { key: "activeCases", color: "#ef4444" },
    { key: "resolvedCases", color: "#10b981" },
    { key: "unassigned", color: "#94a3b8", dashed: true },
  ],
  outcomes: [
    { key: "paid", color: "#10b981" },
    { key: "legal", color: "#334155" },
    { key: "writtenOff", color: "#ef4444" },
  ],
} as const;

export default function DashboardPage() {
  const { t } = useLocale();
  const { user } = useSession();
  const [period, setPeriod] = useState<(typeof periods)[number]>("month");
  const [chartPeriod, setChartPeriod] = useState<"weekly" | "monthly" | "yearly">("monthly");
  const [chartMode, setChartMode] = useState<keyof typeof chartModes>("financial");
  const [chartType, setChartType] = useState<"chart" | "bars" | "pie">("chart");
  const [wilaya, setWilaya] = useState("");
  const [assignedUserId, setAssignedUserId] = useState("");
  const usersQuery = useQuery({ queryKey: ["users", "dashboard-filter"], queryFn: () => listUsers({ page: 1, limit: 100, sortBy: "username", order: "asc" }), enabled: user?.role === UserRole.ADMIN });
  const selectedAgent = usersQuery.data?.items.find((entry) => entry.id === assignedUserId)?.username;
  const latestTrend = DASHBOARD_RECOVERY_TREND[DASHBOARD_RECOVERY_TREND.length - 1];
  const activeSeries = chartModes[chartMode];
  const pieData = activeSeries.map((series) => ({ ...series, value: latestTrend[series.key] }));

  return <div className="w-full origin-top-left space-y-4 [zoom:0.9] rtl:origin-top-right">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="text-2xl font-bold">{t("dashboard.title")}</h1><p className="mt-1 text-sm text-muted-foreground">{t("dashboard.subtitle")}</p></div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex rounded-full border bg-card p-1 shadow-sm"><span className="flex items-center px-2 text-muted-foreground"><CalendarDays className="size-4" /></span>{periods.map((value) => <button key={value} onClick={() => setPeriod(value)} className={cn("rounded-full px-3 py-1.5 text-xs font-medium transition", period === value ? "bg-red-600 text-white shadow-sm" : "hover:bg-muted")}>{t(`dashboard.${value}`)}</button>)}</div>
        <Select value={wilaya || "ALL"} onValueChange={(value) => setWilaya(value === "ALL" ? "" : value)}><SelectTrigger className={cn(filterTrigger, "w-56")}><span className="flex min-w-0 items-center gap-1.5"><MapPin className="size-4 shrink-0 text-red-600"/><span className="shrink-0 text-muted-foreground">{t("clients.wilayaLabel")}:</span><span className="truncate font-semibold">{wilaya || t("dashboard.allWilayas")}</span></span></SelectTrigger><SelectContent position="popper"><SelectItem value="ALL">{t("dashboard.allWilayas")}</SelectItem>{ALGERIA_WILAYAS.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select>
        {user?.role === UserRole.ADMIN && <Select value={assignedUserId || "ALL"} disabled={usersQuery.isLoading} onValueChange={(value) => setAssignedUserId(value === "ALL" ? "" : value)}><SelectTrigger className={cn(filterTrigger, "w-56")}><span className="flex min-w-0 items-center gap-1.5"><UserRound className="size-4 shrink-0 text-red-600"/><span className="shrink-0 text-muted-foreground">{t("common.agent")}:</span><span className="truncate font-semibold">{selectedAgent || t("dashboard.allAgents")}</span></span></SelectTrigger><SelectContent position="popper"><SelectItem value="ALL">{t("dashboard.allAgents")}</SelectItem>{usersQuery.data?.items.filter((entry) => entry.isActive).map((entry) => <SelectItem key={entry.id} value={entry.id}>{entry.username}</SelectItem>)}</SelectContent></Select>}
      </div>
    </div>

    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{DASHBOARD_KPIS.map((item) => <Card key={item.key} className={cn("gap-0 p-4", tones[item.tone])}><div className="flex items-start justify-between"><span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{t(`dashboard.kpi.${item.key}`)}</span><span>{item.icon}</span></div><div className="mt-3 text-xl font-bold text-foreground">{item.value}</div></Card>)}</div>

    <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
      <Card className="gap-0 p-0"><div className="space-y-3 border-b p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold">{t("dashboard.recoveredVsOngoing")}</h2><p className="text-xs text-muted-foreground">{t("dashboard.portfolioEvolution")}</p></div><div className="flex items-center gap-2"><div className="flex rounded-md bg-muted p-1">{(["weekly", "monthly", "yearly"] as const).map((value) => <button key={value} onClick={() => setChartPeriod(value)} className={cn("rounded px-2 py-1 text-xs", chartPeriod === value && "bg-card font-semibold shadow-sm")}>{t(`dashboard.${value}`)}</button>)}</div><div className="flex rounded-md border bg-card p-1">{chartTypeOptions.map(({ value, icon: Icon }) => <button key={value} type="button" title={t(`dashboard.chartTypes.${value}`)} aria-label={t(`dashboard.chartTypes.${value}`)} onClick={() => setChartType(value)} className={cn("flex size-7 items-center justify-center rounded transition", chartType === value ? "bg-slate-900 text-white shadow-sm dark:bg-white dark:text-slate-900" : "text-muted-foreground hover:bg-muted hover:text-foreground")}><Icon className="size-4"/></button>)}</div></div></div><div className="flex flex-wrap items-center justify-between gap-3"><div className="flex rounded-md bg-muted/60 p-1">{(Object.keys(chartModes) as Array<keyof typeof chartModes>).map((value) => <button key={value} onClick={() => setChartMode(value)} className={cn("rounded px-3 py-1.5 text-xs font-medium text-muted-foreground transition", chartMode === value ? "bg-card text-foreground shadow-sm" : "hover:text-foreground")}>{t(`dashboard.chartModes.${value}`)}</button>)}</div><div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">{activeSeries.map((series) => <span key={series.key} className="flex items-center gap-2"><i className="h-0.5 w-5" style={{ background: series.color }}/>{t(`dashboard.series.${series.key}`)}</span>)}</div></div></div><div className="h-72 p-4">
        {chartType === "chart" && <ResponsiveContainer width="100%" height="100%"><AreaChart data={DASHBOARD_RECOVERY_TREND} margin={{ left: 8, right: 16 }}><defs><linearGradient id="activeArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={activeSeries[0].color} stopOpacity={0.18}/><stop offset="1" stopColor={activeSeries[0].color} stopOpacity={0}/></linearGradient></defs><CartesianGrid vertical={false} strokeDasharray="3 3" className="stroke-border"/><XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fontSize: 11 }}/><YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11 }} tickFormatter={(value) => chartMode === "financial" ? `${(value / 1_000_000).toFixed(1)}M` : String(value)}/><Tooltip formatter={(value, name) => [chartMode === "financial" ? `${Number(value).toLocaleString()} DA` : Number(value).toLocaleString(), t(`dashboard.series.${String(name) as "ongoing"}`)]}/>{activeSeries.map((series, index) => index === 0 ? <Area key={series.key} type="monotone" dataKey={series.key} stroke={series.color} strokeWidth={2.5} strokeDasharray={"dashed" in series && series.dashed ? "4 4" : undefined} fill="url(#activeArea)"/> : <Line key={series.key} type="monotone" dataKey={series.key} stroke={series.color} strokeWidth={2.5} strokeDasharray={"dashed" in series && series.dashed ? "4 4" : undefined}/>)}</AreaChart></ResponsiveContainer>}
        {chartType === "bars" && <ResponsiveContainer width="100%" height="100%"><BarChart data={DASHBOARD_RECOVERY_TREND} margin={{ left: 8, right: 16 }}><CartesianGrid vertical={false} strokeDasharray="3 3" className="stroke-border"/><XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fontSize: 11 }}/><YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11 }} tickFormatter={(value) => chartMode === "financial" ? `${(value / 1_000_000).toFixed(1)}M` : String(value)}/><Tooltip formatter={(value, name) => [chartMode === "financial" ? `${Number(value).toLocaleString()} DA` : Number(value).toLocaleString(), t(`dashboard.series.${String(name) as "ongoing"}`)]}/>{activeSeries.map((series) => <Bar key={series.key} dataKey={series.key} fill={series.color} radius={[4, 4, 0, 0]} maxBarSize={22}/>)}</BarChart></ResponsiveContainer>}
        {chartType === "pie" && <div className="flex h-full items-center justify-center gap-10"><div className="relative h-56 w-56"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={pieData} dataKey="value" nameKey="key" innerRadius={62} outerRadius={92} paddingAngle={2}>{pieData.map((item) => <Cell key={item.key} fill={item.color}/>)}</Pie><Tooltip formatter={(value, name) => [chartMode === "financial" ? `${Number(value).toLocaleString()} DA` : Number(value).toLocaleString(), t(`dashboard.series.${String(name) as "ongoing"}`)]}/></PieChart></ResponsiveContainer><div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"><strong className="text-xl">{chartMode === "financial" ? `${(pieData.reduce((sum, item) => sum + item.value, 0) / 1_000_000).toFixed(1)}M` : pieData.reduce((sum, item) => sum + item.value, 0)}</strong><span className="text-xs text-muted-foreground">{t("dashboard.chartTotal")}</span></div></div><div className="space-y-3">{pieData.map((item) => <div key={item.key} className="flex min-w-44 items-center gap-3 text-sm"><i className="size-2.5 rounded-full" style={{ background: item.color }}/><span className="flex-1 text-muted-foreground">{t(`dashboard.series.${item.key}`)}</span><strong>{chartMode === "financial" ? `${Number(item.value).toLocaleString()} DA` : item.value}</strong></div>)}</div></div>}
      </div></Card>
      <Card className="gap-0 p-0"><div className="border-b p-4"><h2 className="font-semibold">{t("dashboard.fileDistribution")}</h2><p className="text-xs text-muted-foreground">5 465 000 DA {t("dashboard.inCirculation")}</p></div><div className="p-4"><div className="relative mx-auto h-40 w-40"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={DASHBOARD_STATUS_DISTRIBUTION} dataKey="percent" innerRadius={49} outerRadius={69} paddingAngle={1}>{DASHBOARD_STATUS_DISTRIBUTION.map((item) => <Cell key={item.key} fill={item.color}/>)}</Pie></PieChart></ResponsiveContainer><div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"><span className="text-[10px] text-muted-foreground">{t("dashboard.totalDue")}</span><strong>5.47M</strong><span className="text-[10px] text-muted-foreground">DA</span></div></div><div className="mt-3 space-y-2">{DASHBOARD_STATUS_DISTRIBUTION.map((item) => <div key={item.key} className="grid grid-cols-[1fr_52px_70px] items-center gap-2 text-xs"><span className="flex items-center gap-2"><i className="size-2 rounded-full" style={{ background: item.color }}/>{t(`status.${item.key}`)}</span><strong>{item.percent.toFixed(1)}%</strong><span className="text-right font-mono text-muted-foreground">{item.amount}</span></div>)}</div></div></Card>
    </div>

    <div className="grid items-stretch gap-4 xl:grid-cols-2">
      <Card className="gap-0 overflow-hidden p-0"><div className="flex items-center justify-between border-b px-4 py-3"><h2 className="flex items-center gap-2 font-semibold">{t("dashboard.todayActions")}<span className="rounded-full bg-red-600 px-2 py-0.5 text-xs text-white">45</span></h2><Button asChild variant="ghost" size="sm" className="text-red-600"><Link href="/creances">{t("dashboard.viewTasks")}<ArrowRight className="size-4"/></Link></Button></div><div className="p-2">{DASHBOARD_TODAY_ACTIONS.map((action) => <Link href="/creances" key={action.key} className={cn("flex items-center gap-3 rounded-lg px-4 py-3 text-sm hover:bg-muted", action.urgent && "mb-1 border border-red-200 bg-red-50 text-red-700 dark:bg-red-950/20")}><span>{action.icon}</span><strong>{action.count}</strong><span className="flex-1">{t(`dashboard.actions.${action.key}`)}</span>{action.urgent && <span className="rounded bg-red-100 px-2 py-1 text-[10px] font-semibold uppercase">{t("dashboard.urgent")}</span>}<ChevronRight className="size-4 text-muted-foreground"/></Link>)}</div></Card>

      <Card className="gap-0 overflow-hidden p-0"><div className="flex items-center justify-between border-b px-4 py-3"><h2 className="font-semibold">{t("dashboard.upcomingPromises")}</h2><Button asChild variant="ghost" size="sm" className="text-red-600"><Link href="/creances">{t("dashboard.viewAll")}<ArrowRight className="size-4"/></Link></Button></div><div className="grid grid-cols-[minmax(0,1.5fr)_120px_130px_110px] gap-3 border-b bg-muted/45 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"><span>{t("recovery.client")}</span><span>{t("recovery.amount")}</span><span>{t("workflow.promisedDateLabel")}</span><span>{t("common.agent")}</span></div>{DASHBOARD_UPCOMING_PROMISES.map((promise) => <Link href="/creances" key={promise.reference} className={cn("grid grid-cols-[minmax(0,1.5fr)_120px_130px_110px] items-center gap-3 border-b px-4 py-3 text-sm transition last:border-0 hover:bg-muted/50", promise.overdue && "bg-red-50/60 dark:bg-red-950/15")}><span className="min-w-0"><strong className="block truncate font-medium">{promise.client}</strong><span className="font-mono text-[11px] text-muted-foreground">{promise.reference}</span></span><strong className="font-mono">{promise.amount}</strong><span className={cn("flex items-center gap-1 text-xs", promise.overdue ? "font-medium text-red-600" : "text-muted-foreground")}>{promise.overdue && <TriangleAlert className="size-3.5"/>}{promise.date}</span><span className="flex min-w-0 items-center gap-2"><i className="flex size-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold not-italic text-white" style={{ background: promise.color }}>{promise.initials}</i><span className="truncate text-xs">{promise.agent}</span></span></Link>)}</Card>

    </div>

    <Card className="gap-0 overflow-hidden p-0"><div className="flex items-center justify-between border-b px-4 py-3"><h2 className="font-semibold">{t("dashboard.recentActivity")}</h2><span className="text-xs text-muted-foreground">{t("dashboard.realtimeFlow")}</span></div>{DASHBOARD_RECENT_ACTIVITY.map((activity) => <div key={`${activity.reference}-${activity.time}`} className="grid grid-cols-[32px_auto_auto_auto_minmax(0,1fr)_100px_100px] items-center gap-3 border-b px-4 py-2.5 text-sm last:border-0"><span className="flex size-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white" style={{ background: activity.color }}>{activity.initials}</span><strong>{activity.name}</strong><span className="whitespace-nowrap text-muted-foreground">· {t(`dashboard.activityChannels.${activity.channel}`)} ·</span><Link href="/creances" className="whitespace-nowrap font-mono text-xs text-red-600">{activity.reference}</Link><span className="min-w-0 truncate text-muted-foreground">{t(`dashboard.activity.${activity.key}`)}</span><span className={cn("w-fit justify-self-end rounded border px-2 py-0.5 text-[10px] font-medium", activityBadgeTones[activity.badge])}>{t(`dashboard.badges.${activity.badge}`)}</span><span className="text-right text-xs text-muted-foreground">{activity.time === "yesterday1800" ? t("dashboard.activityTimes.yesterday1800") : t("dashboard.ago", { time: activity.time })}</span></div>)}</Card>
  </div>;
}
