"use client";

import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, FileText } from "lucide-react";
import Link from "next/link";
import { useLocale } from "@/lib/i18n/locale-context";
import { formatAmount, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useTablePageSize } from "@/hooks/use-table-page-size";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/empty-state";
import { TableSkeleton } from "@/components/ui/loading-states";
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { PaymentListItem } from "@/types/payment";
import type { Paginated } from "@/types/api";
import type { ListPaymentsQuery } from "@/lib/api/payments";

interface PaymentListProps {
  title?: string;
  queryKey: unknown[];
  queryFn: (query: ListPaymentsQuery) => Promise<Paginated<PaymentListItem>>;
  showCreance?: boolean;
  storageKey?: string;
}

export const PaymentList = ({
  title,
  queryKey,
  queryFn,
  showCreance = true,
  storageKey = "payment-list",
}: PaymentListProps) => {
  const { t } = useLocale();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useTablePageSize(storageKey, 20);
  const [paymentDateFrom, setPaymentDateFrom] = useState("");
  const [paymentDateTo, setPaymentDateTo] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"all" | "VIREMENT" | "CHEQUE">("all");
  const dateRangeLabelId = useId();
  const paymentDateFromId = useId();
  const paymentDateToId = useId();
  const methodSelectId = useId();
  const pageSizeSelectId = useId();

  const queryParams: ListPaymentsQuery = {
    page,
    limit: pageSize,
    paymentDateFrom: paymentDateFrom || undefined,
    paymentDateTo: paymentDateTo || undefined,
    paymentMethod: paymentMethod === "all" ? undefined : paymentMethod,
  };

  const query = useQuery({
    queryKey: [...queryKey, queryParams],
    queryFn: () => queryFn(queryParams),
  });

  if (query.isLoading) {
    return <TableSkeleton rows={5} />;
  }

  if (query.isError) {
    return (
      <Card className="p-5">
        <Alert variant="destructive">
          <AlertDescription>
            {query.error instanceof Error ? query.error.message : t("paymentHistory.loadError")}
          </AlertDescription>
        </Alert>
      </Card>
    );
  }

  const payments = query.data?.items ?? [];
  const pagination = query.data?.pagination;

  if (payments.length === 0) {
    return <EmptyState icon={FileText} className="py-10" title={t("paymentHistory.noPayments")} />;
  }

  const gridTemplate = showCreance
    ? "repeat(4, minmax(140px, 1fr)) 40px"
    : "repeat(3, minmax(140px, 1fr)) 40px";

  return (
    <Card className="overflow-hidden p-0">
      {title && (
        <div className="border-b px-4 py-3 text-lg font-semibold">{title}</div>
      )}
      <div className="flex flex-wrap items-end gap-3 border-b bg-muted/30 px-4 py-3">
        <div className="flex flex-col gap-1">
          <label id={dateRangeLabelId} className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t("paymentHistory.paymentDate")}
          </label>
          <div className="flex items-center gap-2">
            <Input
              id={paymentDateFromId}
              type="date"
              value={paymentDateFrom}
              onChange={(event) => { setPaymentDateFrom(event.target.value); setPage(1); }}
              className="h-8 w-40"
              aria-labelledby={dateRangeLabelId}
            />
            <span className="text-muted-foreground">—</span>
            <Input
              id={paymentDateToId}
              type="date"
              value={paymentDateTo}
              onChange={(event) => { setPaymentDateTo(event.target.value); setPage(1); }}
              className="h-8 w-40"
              aria-labelledby={dateRangeLabelId}
            />
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={methodSelectId} className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t("paymentHistory.paymentMethod")}
          </Label>
          <Select
            value={paymentMethod}
            onValueChange={(value) => { setPaymentMethod(value as "all" | "VIREMENT" | "CHEQUE"); setPage(1); }}
          >
            <SelectTrigger id={methodSelectId} className="h-8 w-48 rounded-full border bg-background px-3 font-semibold text-foreground shadow-none">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              <SelectItem value="all">{t("paymentHistory.allMethods")}</SelectItem>
              <SelectItem value="VIREMENT">{t("paymentHistory.virement")}</SelectItem>
              <SelectItem value="CHEQUE">{t("paymentHistory.cheque")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="overflow-x-auto">
        <div className="grid gap-3 border-b bg-muted/55 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground" style={{ gridTemplateColumns: gridTemplate }}>
          <span className="text-end">{t("paymentHistory.amount")}</span>
          <span>{t("paymentHistory.paymentDate")}</span>
          <span>{t("paymentHistory.paymentMethod")}</span>
          {showCreance && <span>{t("paymentHistory.creance")}</span>}
          <span />
        </div>
        {payments.map((payment) => (
          <PaymentRow key={payment.id} payment={payment} gridTemplate={gridTemplate} showCreance={showCreance} />
        ))}
      </div>
      {pagination && pagination.total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-card px-4 py-3">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Label htmlFor={pageSizeSelectId}>{t("common.pageSize")}</Label>
            <Select
              value={String(pageSize)}
              onValueChange={(value) => {
                setPageSize(Number(value));
                setPage(1);
              }}
            >
              <SelectTrigger
                id={pageSizeSelectId}
                className="h-8 w-24 rounded-full border bg-background px-3 font-semibold text-foreground shadow-none"
              >
                <span>{pageSize}</span>
              </SelectTrigger>
              <SelectContent position="popper" className="w-(--radix-select-trigger-width) min-w-0">
                {[10, 20, 50, 100].map((size) => (
                  <SelectItem key={size} value={String(size)}>
                    {size}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm text-muted-foreground">
              {t("clients.page", { page: pagination.page, totalPages: pagination.totalPages })}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={!pagination.hasPrevious || query.isFetching}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              {t("clients.previous")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!pagination.hasNext || query.isFetching}
              onClick={() => setPage((current) => current + 1)}
            >
              {t("clients.next")}
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
};

const PaymentRow = ({
  payment,
  gridTemplate,
  showCreance,
}: {
  payment: PaymentListItem;
  gridTemplate: string;
  showCreance: boolean;
}) => {
  const { t } = useLocale();
  const [expanded, setExpanded] = useState(false);
  const detailsId = `${payment.id}-details`;
  return (
    <div className="border-b last:border-0">
      <div
        className="grid w-full items-center gap-3 px-4 py-3.5 text-start transition hover:bg-red-50/50 dark:hover:bg-red-950/10"
        style={{ gridTemplateColumns: gridTemplate }}
      >
        <span className="min-w-0 break-words text-end font-mono font-semibold tabular-nums">{formatAmount(payment.amount)}</span>
        <span className="min-w-0 break-words">{formatDate(payment.paymentDate)}</span>
        <span className="min-w-0 truncate text-muted-foreground">{payment.paymentMethod ?? "—"}</span>
        {showCreance && (
          <span className="min-w-0 break-words">
            {payment.creanceId ? (
              <Link
                href={`/creances/${payment.creanceId}`}
                className="font-medium text-red-600 hover:underline"
              >
                {payment.creanceReference ?? payment.creanceCardNum ?? t("paymentHistory.creance")}
              </Link>
            ) : (
              <span className="text-sm text-muted-foreground">{t("paymentHistory.noActiveCreance")}</span>
            )}
          </span>
        )}
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          aria-expanded={expanded}
          aria-controls={detailsId}
          aria-label={t("recovery.showDetails")}
          className="flex size-7 items-center justify-center rounded-full transition-colors"
        >
          <ChevronDown
            className={cn("size-4 text-muted-foreground transition-transform", expanded && "rotate-180")}
          />
        </button>
      </div>
      {expanded && (
        <div id={detailsId} className="bg-muted/20 px-4 pb-4 pt-1 text-sm">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <PaymentField label={t("paymentHistory.numSerie")} value={payment.numSerie} />
            <PaymentField label={t("paymentHistory.codCaisse")} value={payment.codCaisse} />
            <PaymentField label={t("paymentHistory.numDoc")} value={payment.numDoc} />
          </div>
        </div>
      )}
    </div>
  );
};

const PaymentField = ({ label, value }: { label: string; value: string | null }) => (
  <div>
    <div className="text-xs text-muted-foreground">{label}</div>
    <div className="font-mono font-medium tabular-nums">{value ?? "—"}</div>
  </div>
);
