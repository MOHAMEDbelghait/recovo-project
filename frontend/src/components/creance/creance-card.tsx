"use client";

import { ChevronDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { formatAmount, formatDate } from "@/lib/format";
import { can } from "@/lib/auth/permissions";
import { CreanceDocuments } from "@/components/creance/creance-documents";
import { CreanceEditForm } from "@/components/creance/creance-edit-form";
import { useLocale } from "@/lib/i18n/locale-context";
import { useSession } from "@/lib/auth/session-context";
import { statusKey } from "@/lib/i18n/role-label";
import type { CreanceFull } from "@/types/creance";
import { UserRole } from "@/types/user";

interface CreanceCardProps {
  creance: CreanceFull;
  clientId: string;
  role: UserRole | undefined;
  expanded: boolean;
  onToggle: () => void;
}

export const CreanceCard = ({ creance, clientId, role, expanded, onToggle }: CreanceCardProps) => {
  const { t } = useLocale();
  const { user } = useSession();
  const canEdit = can(role, "EDIT_CREANCE") && (role === UserRole.ADMIN || creance.assignedUserId === user?.id);
  const canUpload = role === UserRole.ADMIN || creance.assignedUserId === user?.id;

  return (
    <Card>
      <CardHeader
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        aria-label={`Toggle details for receivable ${creance.reference ?? creance.cardNum ?? "—"}`}
        className="cursor-pointer select-none flex-row items-center justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2"
        onClick={onToggle}
        onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onToggle(); } }}
      >
        <div className="flex items-center gap-3">
          <span className="font-mono font-semibold text-foreground">{creance.account.custcode}</span>
          <Badge variant="secondary">{t(statusKey(creance.status))}</Badge>
          {creance.blacklistReason && <Badge variant="destructive">{creance.blacklistReason}</Badge>}
        </div>
        <div className="flex items-center gap-4">
          <span className="text-sm font-medium">{formatAmount(creance.amount)}</span>
          <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", expanded && "rotate-180")} />
        </div>
      </CardHeader>

      {expanded && (
        <CardContent>
          <Tabs defaultValue="overview">
            <TabsList>
              <TabsTrigger value="overview">{t("creanceCard.overview")}</TabsTrigger>
              <TabsTrigger value="documents">{t("creanceCard.documents")}</TabsTrigger>
              {canEdit && <TabsTrigger value="edit">{t("creanceCard.edit")}</TabsTrigger>}
            </TabsList>

            <TabsContent value="overview" className="grid grid-cols-2 gap-4 pt-2 text-sm sm:grid-cols-3">
              {(() => {
                const terminal = ["PAID", "UNRECOVERED", "WRITTEN_OFF"].includes(creance.status);
                return (
                  <>
                    <Field label={t("recovery.originalTotal")} value={formatAmount(creance.originalTotal)} hint={t("recovery.originalTotalHint")} />
                    <Field label={terminal ? t("recovery.billingInferredPaid") : t("recovery.confirmedPayments")} value={formatAmount(creance.paidAmount)} hint={terminal ? t("recovery.paidAmountTerminalHint") : t("recovery.paidAmountActiveHint")} />
                    <Field label={t("recovery.remainingAmount")} value={formatAmount(creance.remainingAmount)} hint={terminal ? t("recovery.remainingAmountTerminalHint") : t("recovery.remainingAmountActiveHint")} />
                    <Field label={t("creanceCard.unpaidInvoices")} value={String(creance.unpaidInvoiceCount)} />
                  </>
                );
              })()}
              <Field label={t("creanceCard.cardNumber")} value={creance.cardNum ?? "—"} />
              <Field label={t("creanceCard.lastSynced")} value={formatDate(creance.lastSyncedAt)} />
              <Field label={t("creanceCard.blacklistReason")} value={creance.blacklistReason ?? t("creanceCard.none")} />
            </TabsContent>

            <TabsContent value="documents" className="pt-2">
              <CreanceDocuments creanceId={creance.id} canUpload={canUpload} />
            </TabsContent>

            {canEdit && (
              <TabsContent value="edit" className="pt-2">
                <CreanceEditForm creance={creance} clientId={clientId} />
              </TabsContent>
            )}
          </Tabs>
        </CardContent>
      )}
    </Card>
  );
};

const Field = ({ label, value, hint }: { label: string; value: string; hint?: string }) => (
  <div>
    {hint ? (
      <Tooltip>
        <TooltipTrigger asChild>
          <div className="cursor-help text-xs text-muted-foreground underline decoration-dotted underline-offset-2">{label}</div>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs">
          <p className="text-xs">{hint}</p>
        </TooltipContent>
      </Tooltip>
    ) : (
      <div className="text-xs text-muted-foreground">{label}</div>
    )}
    <div className="font-medium">{value}</div>
  </div>
);
