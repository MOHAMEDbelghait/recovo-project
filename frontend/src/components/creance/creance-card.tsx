"use client";

import { ChevronDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { formatAmount, formatDate } from "@/lib/format";
import { can } from "@/lib/auth/permissions";
import { CreanceDocuments } from "@/components/creance/creance-documents";
import { CreanceEditForm } from "@/components/creance/creance-edit-form";
import type { ClientCreanceItem } from "@/types/client";
import type { UserRole } from "@/types/user";

interface CreanceCardProps {
  creance: ClientCreanceItem;
  clientId: string;
  role: UserRole | undefined;
  expanded: boolean;
  onToggle: () => void;
}

export const CreanceCard = ({ creance, clientId, role, expanded, onToggle }: CreanceCardProps) => {
  const canEdit = can(role, "EDIT_CREANCE");

  return (
    <Card>
      <CardHeader
        className="cursor-pointer select-none flex-row items-center justify-between"
        onClick={onToggle}
      >
        <div className="flex items-center gap-3">
          <span className="font-semibold text-red-600">{creance.custcode}</span>
          <Badge variant="secondary">{creance.status.replace(/_/g, " ")}</Badge>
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
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="documents">Documents</TabsTrigger>
              {canEdit && <TabsTrigger value="edit">Edit</TabsTrigger>}
            </TabsList>

            <TabsContent value="overview" className="grid grid-cols-2 gap-4 pt-2 text-sm sm:grid-cols-3">
              <Field label="Unpaid invoices" value={String(creance.unpaidInvoiceCount)} />
              <Field label="Engaged amount" value={formatAmount(creance.engagedAmount)} />
              <Field label="Card number" value={creance.cardNum ?? "—"} />
              <Field label="Last synced" value={formatDate(creance.lastSyncedAt)} />
              <Field label="Blacklist reason" value={creance.blacklistReason ?? "None"} />
            </TabsContent>

            <TabsContent value="documents" className="pt-2">
              <CreanceDocuments creanceId={creance.id} />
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

const Field = ({ label, value }: { label: string; value: string }) => (
  <div>
    <div className="text-xs text-muted-foreground">{label}</div>
    <div className="font-medium">{value}</div>
  </div>
);
