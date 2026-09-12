"use client";

import { useId, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Gavel, Mail, MailOpen, MessageSquareText, MoreHorizontal, Pencil, Phone, Plus, UserRound, UsersRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { assignCreance, getCreance, setRelanceStep, updateCreance } from "@/lib/api/creances";
import { createInteraction, listInteractions, updateInteraction } from "@/lib/api/interactions";
import { listAllUsers } from "@/lib/api/users";
import { formatAmount, formatDate } from "@/lib/format";
import { useSession } from "@/lib/auth/session-context";
import { useLocale } from "@/lib/i18n/locale-context";
import { cn } from "@/lib/utils";
import { useTablePageSize } from "@/hooks/use-table-page-size";
import { formatTrackLabel, PaginationControls } from "@/components/recovery/recovery-shared";
import { EmptyState } from "@/components/ui/empty-state";
import { ListSkeleton } from "@/components/ui/loading-states";
import { WRITE_OFF_REASONS, type CreanceDetail, type CreanceStatus, type WriteOffReason } from "@/types/creance";
import type { Interaction, InteractionType } from "@/types/interaction";
import { UserRole } from "@/types/user";

const refreshDossier = (
  queryClient: ReturnType<typeof useQueryClient>,
  creanceId: string,
  options?: { interactions?: boolean },
) => {
  queryClient.invalidateQueries({ queryKey: ["creance", creanceId] });
  queryClient.invalidateQueries({ queryKey: ["creances"] });
  queryClient.invalidateQueries({ queryKey: ["clients"] });
  queryClient.invalidateQueries({ queryKey: ["client"] });
  queryClient.invalidateQueries({ queryKey: ["account"] });
  queryClient.invalidateQueries({ queryKey: ["creances", "assignment-summary"] });
  if (options?.interactions) queryClient.invalidateQueries({ queryKey: ["interactions", creanceId] });
};

const ALLOWED_CREANCE_TRANSITIONS: Readonly<Record<CreanceStatus, readonly CreanceStatus[]>> = {
  PENDING: ["IN_PROGRESS", "DISPUTED", "LEGAL", "PAID", "UNRECOVERED", "WRITTEN_OFF"],
  IN_PROGRESS: ["DISPUTED", "LEGAL", "PAID", "UNRECOVERED", "WRITTEN_OFF"],
  PROMISED: ["IN_PROGRESS", "DISPUTED", "LEGAL", "PAID", "UNRECOVERED", "WRITTEN_OFF"],
  DISPUTED: ["IN_PROGRESS", "LEGAL", "PAID", "UNRECOVERED", "WRITTEN_OFF"],
  LEGAL: ["IN_PROGRESS", "DISPUTED", "PAID", "UNRECOVERED", "WRITTEN_OFF"],
  PAID: [],
  UNRECOVERED: [],
  WRITTEN_OFF: [],
} as const;

const isAllowedCreanceTransition = (from: CreanceStatus, to: CreanceStatus): boolean =>
  ALLOWED_CREANCE_TRANSITIONS[from].includes(to);

type CreanceActionTarget = {
  id: string;
  status: CreanceStatus;
  blacklistReason: string | null;
  writeOffReason?: WriteOffReason | null;
  assignedUserId: string | null;
};

function usePermissionFlags(creance: { assignedUserId: string | null }) {
  const { user } = useSession();
  const isAssigned = user?.id === creance.assignedUserId;
  const canChangeStatus = user?.role === UserRole.ADMIN || (user?.role === UserRole.USER && isAssigned);
  const canAssign = user?.role === UserRole.ADMIN;
  const canChangeStep = user?.role === UserRole.ADMIN || (user?.role === UserRole.USER && isAssigned);
  return { isAssigned, canChangeStatus, canAssign, canChangeStep };
}

export function EditStatusDialog({ creance, open, onOpenChange }: { creance: CreanceActionTarget; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const allowedTargets = ALLOWED_CREANCE_TRANSITIONS[creance.status];
  const [status, setStatus] = useState<CreanceStatus>(
    allowedTargets.includes(creance.status) ? creance.status : (allowedTargets[0] ?? creance.status)
  );
  const [blacklistReason, setBlacklistReason] = useState(creance.blacklistReason ?? "");
  const [writeOffReason, setWriteOffReason] = useState<WriteOffReason | "">(creance.writeOffReason ?? "");
  const statusSelectId = useId();
  const writeOffSelectId = useId();
  const blacklistReasonId = useId();

  const mutation = useMutation({
    mutationFn: () => {
      if (!isAllowedCreanceTransition(creance.status, status)) {
        throw new Error(t("workflow.invalidStatusTransition"));
      }
      return updateCreance(creance.id, {
        status,
        blacklistReason: blacklistReason || null,
        ...(status === "WRITTEN_OFF" && writeOffReason ? { writeOffReason } : {}),
      });
    },
    onSuccess: () => {
      refreshDossier(queryClient, creance.id);
      onOpenChange(false);
      toast.success(t("workflow.statusUpdated"));
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : t("workflow.updateFailed")),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("workflow.editStatusTitle")}</DialogTitle>
          <DialogDescription>{allowedTargets.length > 0 ? t("workflow.promiseStatusHint") : t("workflow.statusNoTransitions")}</DialogDescription>
        </DialogHeader>
        {allowedTargets.length > 0 ? (
          <div className="space-y-2">
            <Label htmlFor={statusSelectId}>{t("workflow.editStatusTitle")}</Label>
            <Select value={status} onValueChange={(value) => setStatus(value as CreanceStatus)}>
              <SelectTrigger id={statusSelectId} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper" align="start" sideOffset={4} className="w-(--radix-select-trigger-width) min-w-0">
                {allowedTargets.map((value) => (
                  <SelectItem key={value} value={value}>{t(`status.${value}`)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : (
          <div className="rounded-lg border bg-muted/50 p-3 text-sm text-muted-foreground">
            {t(`status.${creance.status}`)}
          </div>
        )}
        {status === "WRITTEN_OFF" && allowedTargets.length > 0 && (
          <div className="space-y-2">
            <Label htmlFor={writeOffSelectId}>{t("writeOff.reasonLabel")}</Label>
            <Select value={writeOffReason} onValueChange={(value) => setWriteOffReason(value as WriteOffReason)}>
              <SelectTrigger id={writeOffSelectId} className="w-full">
                <SelectValue placeholder={t("writeOff.reasonPlaceholder")} />
              </SelectTrigger>
              <SelectContent position="popper" align="start" sideOffset={4} className="w-(--radix-select-trigger-width) min-w-0">
                {WRITE_OFF_REASONS.map((reason) => (
                  <SelectItem key={reason} value={reason}>{t(`writeOff.${reason}`)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="space-y-2">
          <Label htmlFor={blacklistReasonId}>{t("workflow.blacklistReason")}</Label>
          <Textarea id={blacklistReasonId} value={blacklistReason} onChange={(event) => setBlacklistReason(event.target.value)} placeholder={t("workflow.blacklistReason")} />
        </div>
        <DialogFooter>
          <Button onClick={() => mutation.mutate()} disabled={allowedTargets.length === 0 || !allowedTargets.includes(status) || mutation.isPending || (status === "WRITTEN_OFF" && !writeOffReason)}>
            {t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function AssignDialog({ creance, open, onOpenChange }: { creance: CreanceActionTarget; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useLocale();
  const { user } = useSession();
  const queryClient = useQueryClient();
  const [assignedUserId, setAssignedUserId] = useState(creance.assignedUserId ?? "");
  const canAssign = user?.role === UserRole.ADMIN;
  const usersQuery = useQuery({
    queryKey: ["users", "all"],
    queryFn: listAllUsers,
    enabled: open && canAssign,
  });
  const activeUsers = usersQuery.data?.filter((entry) => entry.isActive) ?? [];
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const handleUserKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (activeUsers.length === 0) return;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      event.preventDefault();
      const nextIndex = (index + 1) % activeUsers.length;
      setAssignedUserId(activeUsers[nextIndex].id);
      itemRefs.current[nextIndex]?.focus();
    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
      event.preventDefault();
      const prevIndex = (index - 1 + activeUsers.length) % activeUsers.length;
      setAssignedUserId(activeUsers[prevIndex].id);
      itemRefs.current[prevIndex]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      setAssignedUserId(activeUsers[0].id);
      itemRefs.current[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      setAssignedUserId(activeUsers[activeUsers.length - 1].id);
      itemRefs.current[activeUsers.length - 1]?.focus();
    }
  };

  const mutation = useMutation({
    mutationFn: () => assignCreance(creance.id, assignedUserId.trim()),
    onSuccess: () => {
      refreshDossier(queryClient, creance.id);
      onOpenChange(false);
      toast.success(t("workflow.assignmentUpdated"));
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : t("workflow.assignmentFailed")),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("workflow.assignTitle")}</DialogTitle>
          <DialogDescription>{t("workflow.assignDescription")}</DialogDescription>
        </DialogHeader>
        <div>
          <div className="mb-2 text-sm font-semibold">{t("recovery.activeUsers")}</div>
          {usersQuery.isLoading && <div className="rounded-lg border p-4 text-sm text-muted-foreground">{t("common.loading")}</div>}
          {usersQuery.isError && <div className="rounded-lg border border-destructive/30 p-4 text-sm text-destructive">{t("recovery.usersLoadFailed")}</div>}
          <div role="radiogroup" aria-label={t("recovery.activeUsers")} className="max-h-72 space-y-2 overflow-y-auto pe-1">
            {activeUsers.map((entry, index) => (
              <button
                type="button"
                ref={(node) => { itemRefs.current[index] = node; }}
                role="radio"
                aria-checked={assignedUserId === entry.id}
                tabIndex={assignedUserId === entry.id ? 0 : -1}
                key={entry.id}
                onClick={() => setAssignedUserId(entry.id)}
                onKeyDown={(event) => handleUserKeyDown(event, index)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-lg border p-3 text-start transition",
                  assignedUserId === entry.id
                    ? "border-red-600 bg-red-50 ring-2 ring-red-600/15 dark:bg-red-950/30"
                    : "hover:border-red-300 hover:bg-muted/50",
                )}
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-red-600 font-semibold text-white">
                  {entry.username.charAt(0).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{entry.username}</span>
                  <span className="block text-xs text-muted-foreground">{t(`roles.${entry.role}`)}</span>
                </span>
                <span aria-hidden="true" className={cn("size-4 rounded-full border-2", assignedUserId === entry.id ? "border-red-600 bg-red-600 ring-2 ring-white" : "border-muted-foreground/40")} />
              </button>
            ))}
          </div>
          {usersQuery.data && activeUsers.length === 0 && (
            <div className="rounded-lg border p-4 text-sm text-muted-foreground">{t("recovery.noActiveUsers")}</div>
          )}
        </div>
        <DialogFooter>
          <Button onClick={() => mutation.mutate()} disabled={!assignedUserId || mutation.isPending}>
            {t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RecoveryStepDialog({ creance, open, onOpenChange }: { creance: CreanceDetail; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const [step, setStep] = useState(String(creance.relanceProgress.currentStepIndex));
  const stepSelectId = useId();

  const mutation = useMutation({
    mutationFn: () => setRelanceStep(creance.id, Number(step)),
    onSuccess: () => {
      refreshDossier(queryClient, creance.id);
      onOpenChange(false);
      toast.success(t("workflow.stepUpdated"));
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : t("workflow.updateFailed")),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("workflow.recoveryStep")}</DialogTitle>
          <DialogDescription>{t("workflow.recoveryStepDescription", { track: t("recovery.track", { track: formatTrackLabel(creance.relanceTrackId) }) })}</DialogDescription>
        </DialogHeader>
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          {t("workflow.recoveryStepSchedulerWarning")}
        </div>
        <div className="space-y-2">
          <Label htmlFor={stepSelectId}>{t("workflow.recoveryStep")}</Label>
          <Select value={step} onValueChange={setStep}>
            <SelectTrigger id={stepSelectId} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper" align="start" sideOffset={4} className="max-h-48 w-(--radix-select-trigger-width) min-w-0">
              {creance.relanceProgress.steps.map((item) => (
                <SelectItem key={item.stepIndex} value={String(item.stepIndex)}>
                  {t("workflow.step", { step: item.stepIndex + 1, days: item.daysSinceCreation })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter className="pt-2">
          <Button onClick={() => mutation.mutate()} disabled={Number(step) === creance.relanceProgress.currentStepIndex || mutation.isPending}>
            {t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CreanceActions({ creance }: { creance: CreanceDetail }) {
  const { t } = useLocale();
  const { canChangeStatus: canChangeStatusByPermission, canAssign, canChangeStep } = usePermissionFlags(creance);
  const statusTargets = ALLOWED_CREANCE_TRANSITIONS[creance.status];
  const canChangeStatus = canChangeStatusByPermission && statusTargets.length > 0;
  const [statusOpen, setStatusOpen] = useState(false);
  const [statusSession, setStatusSession] = useState(0);
  const [assignmentOpen, setAssignmentOpen] = useState(false);
  const [assignmentSession, setAssignmentSession] = useState(0);
  const [stepOpen, setStepOpen] = useState(false);
  const [stepSession, setStepSession] = useState(0);

  return (
    <div className="flex flex-wrap gap-2">
      {canAssign && (
        <Button variant="outline" onClick={() => { setAssignmentSession((s) => s + 1); setAssignmentOpen(true); }}>
          <UserRound className="size-4" />{t("workflow.assign")}
        </Button>
      )}
      {canChangeStatus && (
        <Button variant="outline" onClick={() => { setStatusSession((s) => s + 1); setStatusOpen(true); }}>
          <FileText className="size-4" />{t("workflow.editStatus")}
        </Button>
      )}
      {canChangeStep && (
        <Button variant="outline" onClick={() => { setStepSession((s) => s + 1); setStepOpen(true); }}>
          <UsersRound className="size-4" />{t("workflow.recoveryStep")}
        </Button>
      )}
      <EditStatusDialog key={`status-${creance.id}-${statusSession}`} creance={creance} open={statusOpen} onOpenChange={setStatusOpen} />
      <AssignDialog key={`assign-${creance.id}-${assignmentSession}`} creance={creance} open={assignmentOpen} onOpenChange={setAssignmentOpen} />
      <RecoveryStepDialog key={`step-${creance.id}-${stepSession}`} creance={creance} open={stepOpen} onOpenChange={setStepOpen} />
    </div>
  );
}

export function CreanceRowActions({ creance, className }: { creance: CreanceActionTarget; className?: string }) {
  const { t } = useLocale();
  const { canChangeStatus: canChangeStatusByPermission, canAssign } = usePermissionFlags(creance);
  const statusTargets = ALLOWED_CREANCE_TRANSITIONS[creance.status];
  const canChangeStatus = canChangeStatusByPermission && statusTargets.length > 0;
  const [statusOpen, setStatusOpen] = useState(false);
  const [statusSession, setStatusSession] = useState(0);
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignmentSession, setAssignmentSession] = useState(0);

  if (!canChangeStatus && !canAssign) return null;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className={cn("size-7", className)}
            onClick={(event) => event.stopPropagation()}
            aria-label={t("common.actions")}
          >
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {canChangeStatus && <DropdownMenuItem onSelect={() => { setStatusSession((s) => s + 1); setStatusOpen(true); }}>{t("workflow.editStatus")}</DropdownMenuItem>}
          {canAssign && <DropdownMenuItem onSelect={() => { setAssignmentSession((s) => s + 1); setAssignOpen(true); }}>{t("workflow.assign")}</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
      <EditStatusDialog key={`status-${creance.id}-${statusSession}`} creance={creance} open={statusOpen} onOpenChange={setStatusOpen} />
      <AssignDialog key={`assign-${creance.id}-${assignmentSession}`} creance={creance} open={assignOpen} onOpenChange={setAssignOpen} />
    </>
  );
}

const InteractionIcon = ({ type }: { type: InteractionType }) => {
  if (type === "CALL") return <Phone className="size-4 text-red-600" />;
  if (type === "EMAIL") return <Mail className="size-4 text-red-600" />;
  if (type === "COURIER") return <MailOpen className="size-4 text-red-600" />;
  if (type === "MISE_EN_DEMEURE") return <Gavel className="size-4 text-red-600" />;
  return <MessageSquareText className="size-4 text-red-600" />;
};

const INTERACTION_TYPES: InteractionType[] = ["CALL", "EMAIL", "SMS", "VISIT", "COURIER", "MISE_EN_DEMEURE"];
const interactionMessageKey = (value: InteractionType) => ({ CALL: "call", EMAIL: "email", SMS: "sms", VISIT: "visit", COURIER: "courier", MISE_EN_DEMEURE: "miseEnDemeure" } as const)[value];

function EditInteractionDialog({ creanceId, interaction }: { creanceId: string; interaction: Interaction }) {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<InteractionType>(interaction.type);
  const [notes, setNotes] = useState(interaction.notes);
  const existingPromise = Boolean(interaction.promisedAmount && interaction.promisedDate);
  const [hasPromise, setHasPromise] = useState(existingPromise);
  const [promisedAmount, setPromisedAmount] = useState(interaction.promisedAmount ?? "");
  const [promisedDate, setPromisedDate] = useState(interaction.promisedDate?.slice(0, 10) ?? "");
  const interactionTypeSelectId = useId();
  const notesId = useId();
  const promiseCheckboxId = useId();
  const promisedAmountId = useId();
  const promisedDateId = useId();
  const mutation = useMutation({
    mutationFn: () => updateInteraction(creanceId, interaction.id, { type, notes: notes.trim(), ...(hasPromise ? { promisedAmount, promisedDate } : {}) }),
    onSuccess: () => {
      refreshDossier(queryClient, creanceId, { interactions: true });
      setOpen(false);
      toast.success(t("workflow.interactionUpdated"));
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : t("workflow.interactionUpdateFailed")),
  });
  const valid = notes.trim().length > 0 && (!hasPromise || (Number(promisedAmount) > 0 && Boolean(promisedDate)));
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="h-7 gap-1.5 px-2 text-xs text-red-600">
          <Pencil className="size-3.5" />{t("workflow.modifyInteraction")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("workflow.modifyInteraction")}</DialogTitle>
          <DialogDescription>{t("workflow.modifyInteractionDescription")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor={interactionTypeSelectId}>{t("recovery.type")}</Label>
          <Select value={type} onValueChange={(value) => setType(value as InteractionType)}>
            <SelectTrigger id={interactionTypeSelectId} className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent position="popper" align="start" sideOffset={4} className="w-(--radix-select-trigger-width) min-w-0">
              {INTERACTION_TYPES.map((value) => <SelectItem key={value} value={value}>{t(`workflow.${interactionMessageKey(value)}`)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor={notesId}>{t("workflow.notes")}</Label>
          <Textarea id={notesId} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder={t("workflow.notes")} maxLength={2000} />
        </div>
        <label htmlFor={promiseCheckboxId} className="flex items-center gap-2 text-sm">
          <input id={promiseCheckboxId} type="checkbox" checked={hasPromise} disabled={existingPromise} onChange={(event) => setHasPromise(event.target.checked)} />
          {t("workflow.paymentPromise")}
        </label>
        {hasPromise && (
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor={promisedAmountId}>{t("workflow.promisedAmount")}</Label>
              <Input id={promisedAmountId} type="number" min="0.01" step="0.01" value={promisedAmount} onChange={(event) => setPromisedAmount(event.target.value)} placeholder={t("workflow.promisedAmount")} />
            </div>
            <div className="space-y-2">
              <Label htmlFor={promisedDateId}>{t("paymentImport.date")}</Label>
              <Input id={promisedDateId} type="date" value={promisedDate} onChange={(event) => setPromisedDate(event.target.value)} />
            </div>
          </div>
        )}
        <DialogFooter>
          <Button onClick={() => mutation.mutate()} disabled={!valid || mutation.isPending}>
            {mutation.isPending ? t("workflow.saving") : t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AddInteractionForm({ creanceId, onClose }: { creanceId: string; onClose: () => void }) {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const currentCreanceQuery = useQuery({ queryKey: ["creance", creanceId], queryFn: () => getCreance(creanceId), enabled: Boolean(creanceId) });
  const currentCreance = currentCreanceQuery.data;
  const [type, setType] = useState<InteractionType>("CALL");
  const [notes, setNotes] = useState("");
  const [hasPromise, setHasPromise] = useState(false);
  const [promisedAmount, setPromisedAmount] = useState("");
  const [promisedDate, setPromisedDate] = useState("");
  const promiseChangesStatus = currentCreance?.status === "PENDING" || currentCreance?.status === "IN_PROGRESS";
  const interactionTypeSelectId = useId();
  const notesId = useId();
  const promiseCheckboxId = useId();
  const promisedAmountId = useId();
  const promisedDateId = useId();
  const mutation = useMutation({
    mutationFn: () => createInteraction(creanceId, { type, notes: notes.trim(), ...(hasPromise ? { promisedAmount, promisedDate } : {}) }),
    onSuccess: () => {
      refreshDossier(queryClient, creanceId, { interactions: true });
      onClose();
      toast.success(hasPromise ? t(promiseChangesStatus ? "workflow.interactionAddedWithPromise" : "workflow.interactionAddedPromiseNoStatus") : t("workflow.interactionAdded"));
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : t("workflow.interactionFailed")),
  });
  const valid = notes.trim().length > 0 && (!hasPromise || (Number(promisedAmount) > 0 && Boolean(promisedDate)));
  const interactionLabel = (value: InteractionType) => t(`workflow.${interactionMessageKey(value)}`);
  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{t("workflow.addInteraction")}</DialogTitle>
        <DialogDescription>{t("workflow.addInteractionDescription")}</DialogDescription>
      </DialogHeader>
      <div className="space-y-2">
        <Label htmlFor={interactionTypeSelectId}>{t("recovery.type")}</Label>
        <Select value={type} onValueChange={(value) => setType(value as InteractionType)}>
          <SelectTrigger id={interactionTypeSelectId} className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent position="popper" align="start" sideOffset={4} className="w-(--radix-select-trigger-width) min-w-0">
            {INTERACTION_TYPES.map((value) => <SelectItem key={value} value={value}>{interactionLabel(value)}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor={notesId}>{t("workflow.notes")}</Label>
        <Textarea id={notesId} data-quick-action-input value={notes} onChange={(event) => setNotes(event.target.value)} placeholder={t("workflow.notes")} maxLength={2000} />
      </div>
      <label htmlFor={promiseCheckboxId} className="flex items-center gap-2 text-sm">
        <input id={promiseCheckboxId} type="checkbox" checked={hasPromise} onChange={(event) => setHasPromise(event.target.checked)} />
        {t("workflow.paymentPromise")}
      </label>
      {hasPromise && (
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor={promisedAmountId}>{t("workflow.promisedAmount")}</Label>
            <Input id={promisedAmountId} type="number" min="0.01" step="0.01" value={promisedAmount} onChange={(event) => setPromisedAmount(event.target.value)} placeholder={t("workflow.promisedAmount")} />
          </div>
          <div className="space-y-2">
            <Label htmlFor={promisedDateId}>{t("paymentImport.date")}</Label>
            <Input id={promisedDateId} type="date" value={promisedDate} onChange={(event) => setPromisedDate(event.target.value)} />
          </div>
        </div>
      )}
      <DialogFooter>
        <Button onClick={() => mutation.mutate()} disabled={!valid || mutation.isPending}>
          {t("common.save")}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

export function InteractionsPanel({ creanceId, canAdd = true }: { creanceId: string; canAdd?: boolean }) {
  const { t } = useLocale();
  const { user } = useSession();
  const [open, setOpen] = useState(false);
  const [dialogSession, setDialogSession] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useTablePageSize("interactions", 20);
  const query = useQuery({
    queryKey: ["interactions", creanceId, { page, limit: pageSize }],
    queryFn: () => listInteractions(creanceId, { page, limit: pageSize }),
    enabled: Boolean(creanceId),
  });
  const pagination = query.data?.pagination;
  const interactionLabel = (value: InteractionType) => t(`workflow.${interactionMessageKey(value)}`);
  return (
    <Dialog open={open} onOpenChange={(value) => { if (value) setDialogSession((s) => s + 1); setOpen(value); }}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">{t("workflow.interactionHistory")}</h2>
        {canAdd && (
          <DialogTrigger asChild>
            <Button variant="ghost" className="text-red-600 hover:text-red-700" data-quick-action-trigger>
              <Plus className="size-4" />{t("common.add")}
            </Button>
          </DialogTrigger>
        )}
      </div>
      {query.isLoading && <ListSkeleton className="mt-4" />}
      {query.isError && <p className="mt-4 text-sm text-destructive">{query.error instanceof Error ? query.error.message : t("workflow.interactionsLoadFailed")}</p>}
      {query.data?.items.length === 0 && (
        <EmptyState
          className="mt-4 py-6"
          title={t("workflow.noInteractions")}
          action={
            canAdd ? (
              <DialogTrigger asChild>
                <Button size="sm">
                  <Plus className="size-4" />
                  {t("workflow.addInteraction")}
                </Button>
              </DialogTrigger>
            ) : undefined
          }
        />
      )}
      <div className="divide-y">
        {query.data?.items.map((item) => {
          const canEditInteraction = user?.role === UserRole.ADMIN || item.createdByUserId === user?.id;
          return (
            <div key={item.id} className="flex gap-3 py-4">
              <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-red-50 dark:bg-red-950/40">
                <InteractionIcon type={item.type} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{interactionLabel(item.type)}</span>
                  <span className="flex items-center gap-2">
                    {canEditInteraction && <EditInteractionDialog creanceId={creanceId} interaction={item} />}
                    <span className="text-xs text-muted-foreground">{formatDate(item.createdAt)}</span>
                  </span>
                </div>
                <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{item.notes}</p>
                {item.promisedAmount && item.promisedDate && (
                  <div className="mt-3 inline-flex rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 font-mono text-sm font-semibold text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
                    {formatAmount(item.promisedAmount)} · {formatDate(item.promisedDate)}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {pagination && pagination.total > 0 && (
        <PaginationControls
          page={pagination.page}
          pageSize={pageSize}
          totalPages={pagination.totalPages}
          hasPrevious={pagination.hasPrevious}
          hasNext={pagination.hasNext}
          onPageChange={setPage}
          onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
        />
      )}
      <AddInteractionForm key={`interaction-${creanceId}-${dialogSession}`} creanceId={creanceId} onClose={() => setOpen(false)} />
    </Dialog>
  );
}
