"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { updateCreance } from "@/lib/api/creances";
import { PendingBackendError } from "@/lib/api/pending-endpoints";
import { useLocale } from "@/lib/i18n/locale-context";
import { statusKey } from "@/lib/i18n/role-label";
import { CREANCE_STATUS, WRITE_OFF_REASONS, type CreanceStatus, type WriteOffReason } from "@/types/creance";
import type { ClientCreanceItem } from "@/types/client";

export const CreanceEditForm = ({ creance, clientId }: { creance: ClientCreanceItem; clientId: string }) => {
  const { t } = useLocale();
  const [status, setStatus] = useState<CreanceStatus>(creance.status as CreanceStatus);
  const [blacklistReason, setBlacklistReason] = useState(creance.blacklistReason ?? "");
  const [writeOffReason, setWriteOffReason] = useState<WriteOffReason | "">("");
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: () => updateCreance(creance.id, { status, blacklistReason: blacklistReason || null, ...(status === "WRITTEN_OFF" && writeOffReason ? { writeOffReason } : {}) }),
    onSuccess: () => {
      toast.success(t("creanceEdit.updatedToast"));
      queryClient.invalidateQueries({ queryKey: ["client", clientId] });
    },
  });

  const pendingError = mutation.error instanceof PendingBackendError ? mutation.error : null;
  const otherError = mutation.error && !pendingError ? mutation.error : null;

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        mutation.mutate();
      }}
    >
      {pendingError && (
        <Alert>
          <AlertTitle>{t("creanceEdit.notAvailableYetTitle")}</AlertTitle>
          <AlertDescription>{pendingError.message}</AlertDescription>
        </Alert>
      )}
      {otherError && (
        <Alert variant="destructive">
          <AlertDescription>{otherError.message}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-2">
        <Label>{t("creanceEdit.statusLabel")}</Label>
        <Select value={status} onValueChange={(v) => setStatus(v as CreanceStatus)}>
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CREANCE_STATUS.map((s) => (
              <SelectItem key={s} value={s}>
                {t(statusKey(s))}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {status === "WRITTEN_OFF" && (
        <div className="space-y-2">
          <Label>{t("writeOff.reasonLabel")}</Label>
          <Select value={writeOffReason} onValueChange={(value) => setWriteOffReason(value as WriteOffReason)}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder={t("writeOff.reasonPlaceholder")} />
            </SelectTrigger>
            <SelectContent>
              {WRITE_OFF_REASONS.map((reason) => (
                <SelectItem key={reason} value={reason}>
                  {t(`writeOff.${reason}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="blacklistReason">{t("creanceEdit.blacklistReasonLabel")}</Label>
        <Textarea
          id="blacklistReason"
          value={blacklistReason}
          onChange={(e) => setBlacklistReason(e.target.value)}
          placeholder={t("creanceEdit.blacklistReasonPlaceholder")}
          rows={3}
        />
      </div>

      <Button type="submit" disabled={mutation.isPending || (status === "WRITTEN_OFF" && !writeOffReason)} className="gap-2">
        {mutation.isPending && <Loader2 className="size-4 animate-spin" />}
        {t("creanceEdit.saveChanges")}
      </Button>
    </form>
  );
};
