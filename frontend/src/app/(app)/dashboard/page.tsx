"use client";

import { useState } from "react";
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { TrendingUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useLocale } from "@/lib/i18n/locale-context";
import {
  MOCK_CLASS_DISTRIBUTION,
  MOCK_CLASS_TOTAL,
  MOCK_DEBT_OVER_TIME,
  MOCK_DEBT_TOTAL,
  MOCK_DEBT_TREND_PCT,
} from "@/lib/mock-dashboard-data";

// Stable ids as the Select's value (not the translated display text — that shouldn't double as
// an identifier), mapped to message keys for display.
const RANGE_OPTIONS = [
  { value: "R90", labelKey: "dashboard.range90" },
  { value: "R180", labelKey: "dashboard.range180" },
  { value: "R365", labelKey: "dashboard.range365" },
] as const;
const PERIODS = [
  { value: "MONTHLY", labelKey: "dashboard.monthly" },
  { value: "TRIMESTRE", labelKey: "dashboard.trimestre" },
  { value: "SEMESTRE", labelKey: "dashboard.semestre" },
] as const;

export default function DashboardPage() {
  const { t } = useLocale();
  const [range, setRange] = useState<(typeof RANGE_OPTIONS)[number]["value"]>("R90");
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["value"]>("MONTHLY");

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{t("dashboard.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("dashboard.subtitle")}</p>
        </div>
        <Select value={range} onValueChange={(v) => setRange(v as typeof range)}>
          <SelectTrigger className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {RANGE_OPTIONS.map((r) => (
              <SelectItem key={r.value} value={r.value}>
                {t(r.labelKey)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t("dashboard.debtOverTime")}
              </span>
              <Badge variant="destructive" className="gap-1">
                <TrendingUp className="size-3" />
                {MOCK_DEBT_TREND_PCT}%
              </Badge>
            </div>
            <div className="text-3xl font-bold">${MOCK_DEBT_TOTAL.toLocaleString()}</div>
          </CardHeader>
          <CardContent>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={MOCK_DEBT_OVER_TIME} margin={{ left: -20 }}>
                  <defs>
                    <linearGradient id="debtGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--destructive)" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="var(--destructive)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-border" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={(v) => `${v / 1000}K`} />
                  <Tooltip formatter={(value) => `$${Number(value).toLocaleString()}`} />
                  <Area
                    type="monotone"
                    dataKey="amount"
                    stroke="var(--destructive)"
                    strokeWidth={2}
                    fill="url(#debtGradient)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-4 flex gap-2">
              {PERIODS.map((p) => (
                <Button
                  key={p.value}
                  size="sm"
                  variant={period === p.value ? "default" : "outline"}
                  className={cn(period === p.value && "bg-red-600 hover:bg-red-700")}
                  onClick={() => setPeriod(p.value)}
                >
                  {t(p.labelKey)}
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t("dashboard.totalDebtsOfClass")}
            </span>
            <div className="text-3xl font-bold">{MOCK_CLASS_TOTAL}</div>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-6">
              <div className="h-48 w-48 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={MOCK_CLASS_DISTRIBUTION}
                      dataKey="count"
                      nameKey="label"
                      innerRadius={55}
                      outerRadius={80}
                      paddingAngle={2}
                    >
                      {MOCK_CLASS_DISTRIBUTION.map((entry) => (
                        <Cell key={entry.key} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="space-y-2 text-sm">
                {MOCK_CLASS_DISTRIBUTION.map((c) => (
                  <li key={c.key} className="flex items-center gap-2">
                    <span className="size-2.5 rounded-full" style={{ backgroundColor: c.color }} />
                    <span className="text-muted-foreground">{c.label}</span>
                    <span className="ms-auto font-semibold">{c.count}</span>
                  </li>
                ))}
              </ul>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {MOCK_CLASS_DISTRIBUTION.map((c) => (
          <Card key={c.key}>
            <CardContent className="flex items-center justify-between pt-6">
              <span className="flex items-center gap-2 font-medium">
                <span className="size-2.5 rounded-full" style={{ backgroundColor: c.color }} />
                {c.label}
              </span>
              <span className="text-lg font-bold" style={{ color: c.color }}>
                ${c.amount.toLocaleString()}
              </span>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
