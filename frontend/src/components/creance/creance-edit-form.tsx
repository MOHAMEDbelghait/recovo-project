"use client";

import { useId, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { updateCreance } from "@/lib/api/creances";
import { useLocale } from "@/lib/i18n/locale-context";
import { statusKey } from "@/lib/i18n/role-label";
import { CREANCE_STATUS, WRITE_OFF_REASONS, type CreanceFull, type CreanceStatus, type WriteOffReason } from "@/types/creance";

export const CreanceEditForm = ({ creance, clientId }: { creance: CreanceFull; clientId: string }) => {
  const { t } = useLocale();
  const [status, setStatus] = useState<CreanceStatus>(creance.status as CreanceStatus);
  const [blacklistReason, setBlacklistReason] = useState(creance.blacklistReason ?? "");
  const [writeOffReason, setWriteOffReason] = useState<WriteOffReason | "">(creance.writeOffReason ?? "");
  const queryClient = useQueryClient();
  const statusSelectId = useId();
  const writeOffSelectId = useId();

  const mutation = useMutation({
    mutationFn: () => updateCreance(creance.id, { status, blacklistReason: blacklistReason || null, ...(status === "WRITTEN_OFF" && writeOffReason ? { writeOffReason } : {}) }),
    onSuccess: () => {
      toast.success(t("creanceEdit.updatedToast"));
      queryClient.invalidateQueries({ queryKey: ["creance", creance.id] });
      queryClient.invalidateQueries({ queryKey: ["creances"] });
      queryClient.invalidateQueries({ queryKey: ["clients"] });
      queryClient.invalidateQueries({ queryKey: ["client", clientId] });
      queryClient.invalidateQueries({ queryKey: ["account", creance.accountId] });
      queryClient.invalidateQueries({ queryKey: ["creances", "assignment-summary"] });
    },
  });

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        mutation.mutate();
      }}
    >
      {mutation.error && (
        <Alert variant="destructive">
          <AlertDescription>{mutation.error.message}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-2">
        <Label htmlFor={statusSelectId}>{t("creanceEdit.statusLabel")}</Label>
        <Select value={status} onValueChange={(v) => setStatus(v as CreanceStatus)}>
          <SelectTrigger id={statusSelectId} className="w-full">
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
          <Label htmlFor={writeOffSelectId}>{t("writeOff.reasonLabel")}</Label>
          <Select value={writeOffReason} onValueChange={(value) => setWriteOffReason(value as WriteOffReason)}>
            <SelectTrigger id={writeOffSelectId} className="w-full">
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
