"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { listAccountPayments } from "@/lib/api/payments";
import { useLocale } from "@/lib/i18n/locale-context";
import { formatAmount, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useTablePageSize } from "@/hooks/use-table-page-size";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { PaymentListItem } from "@/types/payment";

interface AccountPaymentsProps {
  accountId: string;
}

export const AccountPayments = ({ accountId }: AccountPaymentsProps) => {
  const { t } = useLocale();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useTablePageSize("account-payments", 20);
  const query = useQuery({
    queryKey: ["account-payments", accountId, { page, limit: pageSize }],
    queryFn: () => listAccountPayments(accountId, { page, limit: pageSize }),
    enabled: Boolean(accountId),
  });

  if (query.isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 5 }).map((_, index) => (
          <Skeleton key={index} className="h-12 w-full" />
        ))}
      </div>
    );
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
    return <Card className="p-10 text-center text-sm text-muted-foreground">{t("paymentHistory.noPayments")}</Card>;
  }

  return (
    <Card className="overflow-hidden p-0">
      <div className="overflow-hidden">
        <div className="grid grid-cols-[1.2fr_1.2fr_1fr_1fr_40px] gap-3 border-b bg-muted/55 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          <span>{t("paymentHistory.amount")}</span>
          <span>{t("paymentHistory.paymentDate")}</span>
          <span>{t("paymentHistory.paymentMethod")}</span>
          <span>{t("paymentHistory.creance")}</span>
          <span />
        </div>
        {payments.map((payment) => (
          <PaymentRow key={payment.id} payment={payment} />
        ))}
      </div>
      {pagination && pagination.total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-card px-4 py-3">
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            {t("common.pageSize")}
            <Select
              value={String(pageSize)}
              onValueChange={(value) => {
                setPageSize(Number(value));
                setPage(1);
              }}
            >
              <SelectTrigger
                aria-label={t("common.pageSize")}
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
          </label>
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

const PaymentRow = ({ payment }: { payment: PaymentListItem }) => {
  const { t } = useLocale();
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="border-b last:border-0">
      <div className="grid w-full grid-cols-[1.2fr_1.2fr_1fr_1fr_40px] items-center gap-3 px-4 py-3.5 text-start transition hover:bg-red-50/50 dark:hover:bg-red-950/10">
        <span className="min-w-0 break-words font-mono font-semibold">{formatAmount(payment.amount)}</span>
        <span className="min-w-0 break-words">{formatDate(payment.paymentDate)}</span>
        <span className="min-w-0 truncate text-muted-foreground">{payment.paymentMethod ?? "—"}</span>
        <span className="min-w-0 break-words">
          {payment.creanceId ? (
            <Link
              href={`/creances/${payment.creanceId}`}
              className="font-medium text-red-600 hover:underline"
            >
              {t("paymentHistory.creance")}
            </Link>
          ) : (
            <span className="text-sm text-muted-foreground">{t("paymentHistory.noActiveCreance")}</span>
          )}
        </span>
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          className="flex size-7 items-center justify-center rounded-full transition-colors"
        >
          <ChevronDown
            className={cn("size-4 text-muted-foreground transition-transform", expanded && "rotate-180")}
          />
        </button>
      </div>
      {expanded && (
        <div className="bg-muted/20 px-4 pb-4 pt-1 text-sm">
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
    <div className="font-mono font-medium">{value ?? "—"}</div>
  </div>
);
