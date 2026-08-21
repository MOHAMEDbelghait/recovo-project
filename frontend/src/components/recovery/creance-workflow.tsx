"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Mail, MessageSquareText, Phone, Plus, UserRound, UsersRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { assignCreance, setRelanceStep, updateCreance } from "@/lib/api/creances";
import { createInteraction, listInteractions } from "@/lib/api/interactions";
import { listUsers } from "@/lib/api/users";
import { formatAmount, formatDate } from "@/lib/format";
import { useSession } from "@/lib/auth/session-context";
import { useLocale } from "@/lib/i18n/locale-context";
import { cn } from "@/lib/utils";
import { WRITE_OFF_REASONS, type CreanceDetail, type CreanceStatus, type WriteOffReason } from "@/types/creance";
import type { InteractionType } from "@/types/interaction";
import { UserRole } from "@/types/user";

const refreshDossier = (queryClient: ReturnType<typeof useQueryClient>, id: string) => {
  queryClient.invalidateQueries({ queryKey: ["creance", id] });
  queryClient.invalidateQueries({ queryKey: ["creances"] });
  queryClient.invalidateQueries({ queryKey: ["clients"] });
};

export function CreanceActions({ creance }: { creance: CreanceDetail }) {
  const { user } = useSession();
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const [statusOpen, setStatusOpen] = useState(false);
  const [assignmentOpen, setAssignmentOpen] = useState(false);
  const [stepOpen, setStepOpen] = useState(false);
  const [status, setStatus] = useState<CreanceStatus>(creance.status);
  const [blacklistReason, setBlacklistReason] = useState(creance.blacklistReason ?? "");
  const [writeOffReason, setWriteOffReason] = useState<WriteOffReason | "">(creance.writeOffReason ?? "");
  const [assignedUserId, setAssignedUserId] = useState(creance.assignedUserId ?? "");
  const [step, setStep] = useState(String(creance.relanceProgress.currentStepIndex));
  const canChangeStatus = user?.role === UserRole.ADMIN;
  const canAssign = user?.role === UserRole.ADMIN;
  const canChangeStep = user?.role === UserRole.ADMIN;
  const usersQuery = useQuery({
    queryKey: ["users", "creance-assignment"],
    queryFn: () => listUsers({ page: 1, limit: 100, sortBy: "username", order: "asc" }),
    enabled: assignmentOpen && canAssign,
  });

  const statusMutation = useMutation({ mutationFn: () => updateCreance(creance.id, { status, blacklistReason: blacklistReason || null, ...(status === "WRITTEN_OFF" && writeOffReason ? { writeOffReason } : {}) }), onSuccess: () => { refreshDossier(queryClient, creance.id); setStatusOpen(false); toast.success(t("workflow.statusUpdated")); }, onError: (error) => toast.error(error instanceof Error ? error.message : t("workflow.updateFailed")) });
  const assignmentMutation = useMutation({ mutationFn: () => assignCreance(creance.id, assignedUserId.trim()), onSuccess: () => { refreshDossier(queryClient, creance.id); setAssignmentOpen(false); toast.success(t("workflow.assignmentUpdated")); }, onError: (error) => toast.error(error instanceof Error ? error.message : t("workflow.assignmentFailed")) });
  const stepMutation = useMutation({ mutationFn: () => setRelanceStep(creance.id, Number(step)), onSuccess: () => { refreshDossier(queryClient, creance.id); setStepOpen(false); toast.success(t("workflow.stepUpdated")); }, onError: (error) => toast.error(error instanceof Error ? error.message : t("workflow.updateFailed")) });

  return <div className="flex flex-wrap gap-2">
    {canAssign && <Dialog open={assignmentOpen} onOpenChange={setAssignmentOpen}><DialogTrigger asChild><Button variant="outline"><UserRound className="size-4" />{t("workflow.assign")}</Button></DialogTrigger><DialogContent><DialogHeader><DialogTitle>{t("workflow.assignTitle")}</DialogTitle><DialogDescription>{t("workflow.assignDescription")}</DialogDescription></DialogHeader><div><div className="mb-2 text-sm font-semibold">{t("recovery.activeUsers")}</div>{usersQuery.isLoading && <div className="rounded-lg border p-4 text-sm text-muted-foreground">{t("common.loading")}</div>}{usersQuery.isError && <div className="rounded-lg border border-destructive/30 p-4 text-sm text-destructive">{t("recovery.usersLoadFailed")}</div>}<div className="max-h-72 space-y-2 overflow-y-auto pe-1">{usersQuery.data?.items.filter((entry) => entry.isActive).map((entry) => <button type="button" key={entry.id} onClick={() => setAssignedUserId(entry.id)} className={cn("flex w-full items-center gap-3 rounded-lg border p-3 text-start transition", assignedUserId === entry.id ? "border-red-600 bg-red-50 ring-2 ring-red-600/15 dark:bg-red-950/30" : "hover:border-red-300 hover:bg-muted/50")}><span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-red-600 font-semibold text-white">{entry.username.charAt(0).toUpperCase()}</span><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{entry.username}</span><span className="block text-xs text-muted-foreground">{t(`roles.${entry.role}`)}</span></span><span className={cn("size-4 rounded-full border-2", assignedUserId === entry.id ? "border-red-600 bg-red-600 ring-2 ring-white" : "border-muted-foreground/40")} /></button>)}</div>{usersQuery.data && usersQuery.data.items.filter((entry) => entry.isActive).length === 0 && <div className="rounded-lg border p-4 text-sm text-muted-foreground">{t("recovery.noActiveUsers")}</div>}</div><DialogFooter><Button onClick={() => assignmentMutation.mutate()} disabled={!assignedUserId || assignmentMutation.isPending}>{t("common.confirm")}</Button></DialogFooter></DialogContent></Dialog>}
    {canChangeStatus && <Dialog open={statusOpen} onOpenChange={setStatusOpen}><DialogTrigger asChild><Button variant="outline"><FileText className="size-4" />{t("workflow.editStatus")}</Button></DialogTrigger><DialogContent><DialogHeader><DialogTitle>{t("workflow.editStatusTitle")}</DialogTitle><DialogDescription>{t("workflow.promiseStatusHint")}</DialogDescription></DialogHeader><Select value={status} onValueChange={(value) => setStatus(value as CreanceStatus)}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger><SelectContent>{(["PENDING", "IN_PROGRESS", "PAID", "DISPUTED", "LEGAL", "UNRECOVERED", "WRITTEN_OFF"] as CreanceStatus[]).map((value) => <SelectItem key={value} value={value}>{t(`status.${value}`)}</SelectItem>)}</SelectContent></Select>{status === "WRITTEN_OFF" && <Select value={writeOffReason} onValueChange={(value) => setWriteOffReason(value as WriteOffReason)}><SelectTrigger className="w-full"><SelectValue placeholder={t("writeOff.reasonPlaceholder")} /></SelectTrigger><SelectContent>{WRITE_OFF_REASONS.map((reason) => <SelectItem key={reason} value={reason}>{t(`writeOff.${reason}`)}</SelectItem>)}</SelectContent></Select>}<Textarea value={blacklistReason} onChange={(event) => setBlacklistReason(event.target.value)} placeholder={t("workflow.blacklistReason")} /><DialogFooter><Button onClick={() => statusMutation.mutate()} disabled={statusMutation.isPending || (status === "WRITTEN_OFF" && !writeOffReason)}>{t("common.save")}</Button></DialogFooter></DialogContent></Dialog>}
    {canChangeStep && <Dialog open={stepOpen} onOpenChange={setStepOpen}><DialogTrigger asChild><Button variant="outline"><UsersRound className="size-4" />{t("workflow.recoveryStep")}</Button></DialogTrigger><DialogContent><DialogHeader><DialogTitle>{t("workflow.recoveryStep")}</DialogTitle><DialogDescription>{t("workflow.recoveryStepDescription", { track: t("recovery.track", { track: creance.resolvedTrackId.replace("TRACK_", "") }) })}</DialogDescription></DialogHeader><Select value={step} onValueChange={setStep}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger><SelectContent>{creance.relanceProgress.steps.map((item) => <SelectItem key={item.stepIndex} value={String(item.stepIndex)}>{t("workflow.step", { step: item.stepIndex + 1, days: item.daysSinceCreation })}</SelectItem>)}</SelectContent></Select><DialogFooter><Button onClick={() => stepMutation.mutate()} disabled={Number(step) === creance.relanceProgress.currentStepIndex || stepMutation.isPending}>{t("common.save")}</Button></DialogFooter></DialogContent></Dialog>}
  </div>;
}

const InteractionIcon = ({ type }: { type: InteractionType }) => type === "CALL" ? <Phone className="size-4 text-red-600" /> : type === "EMAIL" ? <Mail className="size-4 text-red-600" /> : <MessageSquareText className="size-4 text-red-600" />;

export function InteractionsPanel({ creanceId, canAdd = true }: { creanceId: string; canAdd?: boolean }) {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const currentCreance = queryClient.getQueryData<CreanceDetail>(["creance", creanceId]);
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<InteractionType>("CALL");
  const [notes, setNotes] = useState("");
  const [hasPromise, setHasPromise] = useState(false);
  const [promisedAmount, setPromisedAmount] = useState("");
  const [promisedDate, setPromisedDate] = useState("");
  const promiseChangesStatus = currentCreance?.status === "PENDING" || currentCreance?.status === "IN_PROGRESS";
  const query = useQuery({ queryKey: ["interactions", creanceId], queryFn: () => listInteractions(creanceId) });
  const mutation = useMutation({
    mutationFn: () => createInteraction(creanceId, { type, notes: notes.trim(), ...(hasPromise ? { promisedAmount, promisedDate } : {}) }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["interactions", creanceId] }); refreshDossier(queryClient, creanceId); setOpen(false); setNotes(""); setHasPromise(false); setPromisedAmount(""); setPromisedDate(""); toast.success(hasPromise ? t(promiseChangesStatus ? "workflow.interactionAddedWithPromise" : "workflow.interactionAddedPromiseNoStatus") : t("workflow.interactionAdded")); },
    onError: (error) => toast.error(error instanceof Error ? error.message : t("workflow.interactionFailed")),
  });
  const valid = notes.trim().length > 0 && (!hasPromise || (Number(promisedAmount) > 0 && Boolean(promisedDate)));

  const interactionLabel = (value: InteractionType) => t(`workflow.${value.toLowerCase() as "call" | "email" | "sms" | "visit"}`);
  return <div><div className="flex items-center justify-between gap-3"><h2 className="font-semibold">{t("workflow.interactionHistory")}</h2>{canAdd && <Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button variant="ghost" className="text-red-600 hover:text-red-700"><Plus className="size-4" />{t("common.add")}</Button></DialogTrigger><DialogContent><DialogHeader><DialogTitle>{t("workflow.addInteraction")}</DialogTitle><DialogDescription>{t("workflow.addInteractionDescription")}</DialogDescription></DialogHeader><Select value={type} onValueChange={(value) => setType(value as InteractionType)}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger><SelectContent>{(["CALL", "EMAIL", "SMS", "VISIT"] as InteractionType[]).map((value) => <SelectItem key={value} value={value}>{interactionLabel(value)}</SelectItem>)}</SelectContent></Select><Textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder={t("workflow.notes")} maxLength={2000} /><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={hasPromise} onChange={(event) => setHasPromise(event.target.checked)} />{t("workflow.paymentPromise")}</label>{hasPromise && <div className="grid grid-cols-2 gap-3"><Input type="number" min="0.01" step="0.01" value={promisedAmount} onChange={(event) => setPromisedAmount(event.target.value)} placeholder={t("workflow.promisedAmount")} /><Input type="date" value={promisedDate} onChange={(event) => setPromisedDate(event.target.value)} /></div>}<DialogFooter><Button onClick={() => mutation.mutate()} disabled={!valid || mutation.isPending}>{t("common.save")}</Button></DialogFooter></DialogContent></Dialog>}</div>
    {query.isLoading && <p className="mt-4 text-sm text-muted-foreground">{t("common.loading")}</p>}
    {query.isError && <p className="mt-4 text-sm text-destructive">{query.error instanceof Error ? query.error.message : t("workflow.interactionsLoadFailed")}</p>}
    {query.data?.items.length === 0 && <p className="mt-4 text-sm text-muted-foreground">{t("workflow.noInteractions")}</p>}
    <div className="divide-y">{query.data?.items.map((item) => <div key={item.id} className="flex gap-3 py-4"><span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-red-50 dark:bg-red-950/40"><InteractionIcon type={item.type} /></span><div className="min-w-0 flex-1"><div className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{interactionLabel(item.type)}</span><span className="text-xs text-muted-foreground">{formatDate(item.createdAt)}</span></div><p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{item.notes}</p>{item.promisedAmount && item.promisedDate && <div className="mt-3 inline-flex rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 font-mono text-sm font-semibold text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">{formatAmount(item.promisedAmount)} · {formatDate(item.promisedDate)}</div>}</div></div>)}</div>
  </div>;
}
