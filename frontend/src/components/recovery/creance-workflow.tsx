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
import { formatAmount, formatDate } from "@/lib/format";
import { useSession } from "@/lib/auth/session-context";
import type { CreanceDetail, CreanceStatus } from "@/types/creance";
import type { InteractionType } from "@/types/interaction";
import { UserRole } from "@/types/user";

const INTERACTION_LABELS: Record<InteractionType, string> = { CALL: "Appel", EMAIL: "Email", SMS: "SMS", VISIT: "Visite" };
const STATUS_LABELS: Record<CreanceStatus, string> = {
  PENDING: "En attente", IN_PROGRESS: "En cours", PROMISED: "Promesse", PAID: "Payé",
  DISPUTED: "Contesté", LEGAL: "Juridique", UNRECOVERED: "Irrécouvrable",
};

const refreshDossier = (queryClient: ReturnType<typeof useQueryClient>, id: string) => {
  queryClient.invalidateQueries({ queryKey: ["creance", id] });
  queryClient.invalidateQueries({ queryKey: ["creances"] });
  queryClient.invalidateQueries({ queryKey: ["clients"] });
};

export function CreanceActions({ creance }: { creance: CreanceDetail }) {
  const { user } = useSession();
  const queryClient = useQueryClient();
  const [statusOpen, setStatusOpen] = useState(false);
  const [assignmentOpen, setAssignmentOpen] = useState(false);
  const [stepOpen, setStepOpen] = useState(false);
  const [status, setStatus] = useState<CreanceStatus>(creance.status);
  const [blacklistReason, setBlacklistReason] = useState(creance.blacklistReason ?? "");
  const [assignedUserId, setAssignedUserId] = useState(creance.assignedUserId ?? "");
  const [step, setStep] = useState(String(creance.relanceProgress.currentStepIndex));

  const statusMutation = useMutation({ mutationFn: () => updateCreance(creance.id, { status, blacklistReason: blacklistReason || null }), onSuccess: () => { refreshDossier(queryClient, creance.id); setStatusOpen(false); toast.success("Statut mis à jour."); }, onError: (error) => toast.error(error instanceof Error ? error.message : "Échec de la mise à jour.") });
  const assignmentMutation = useMutation({ mutationFn: () => assignCreance(creance.id, assignedUserId.trim()), onSuccess: () => { refreshDossier(queryClient, creance.id); setAssignmentOpen(false); toast.success("Créance réassignée."); }, onError: (error) => toast.error(error instanceof Error ? error.message : "Échec de l’assignation.") });
  const stepMutation = useMutation({ mutationFn: () => setRelanceStep(creance.id, Number(step)), onSuccess: () => { refreshDossier(queryClient, creance.id); setStepOpen(false); toast.success("Étape de relance mise à jour."); }, onError: (error) => toast.error(error instanceof Error ? error.message : "Échec de la mise à jour.") });
  const canChangeStatus = user?.role === UserRole.SUPER_USER;
  const canAssign = user?.role === UserRole.SUPER_USER;
  const canChangeStep = user?.role === UserRole.ADMIN || user?.role === UserRole.SUPER_USER;

  return <div className="flex flex-wrap gap-2">
    {canAssign && <Dialog open={assignmentOpen} onOpenChange={setAssignmentOpen}><DialogTrigger asChild><Button variant="outline"><UserRound className="size-4" />Assigner</Button></DialogTrigger><DialogContent><DialogHeader><DialogTitle>Assigner la créance</DialogTitle><DialogDescription>Saisissez l’UUID d’un utilisateur actif.</DialogDescription></DialogHeader><Input value={assignedUserId} onChange={(event) => setAssignedUserId(event.target.value)} placeholder="UUID utilisateur" /><DialogFooter><Button onClick={() => assignmentMutation.mutate()} disabled={!assignedUserId.trim() || assignmentMutation.isPending}>Confirmer</Button></DialogFooter></DialogContent></Dialog>}
    {canChangeStatus && <Dialog open={statusOpen} onOpenChange={setStatusOpen}><DialogTrigger asChild><Button variant="outline"><FileText className="size-4" />Modifier statut</Button></DialogTrigger><DialogContent><DialogHeader><DialogTitle>Modifier le statut</DialogTitle><DialogDescription>Une promesse doit être enregistrée depuis une interaction.</DialogDescription></DialogHeader><Select value={status} onValueChange={(value) => setStatus(value as CreanceStatus)}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger><SelectContent>{(Object.keys(STATUS_LABELS) as CreanceStatus[]).filter((value) => value !== "PROMISED").map((value) => <SelectItem key={value} value={value}>{STATUS_LABELS[value]}</SelectItem>)}</SelectContent></Select><Textarea value={blacklistReason} onChange={(event) => setBlacklistReason(event.target.value)} placeholder="Motif de liste noire (facultatif)" /><DialogFooter><Button onClick={() => statusMutation.mutate()} disabled={statusMutation.isPending}>Enregistrer</Button></DialogFooter></DialogContent></Dialog>}
    {canChangeStep && <Dialog open={stepOpen} onOpenChange={setStepOpen}><DialogTrigger asChild><Button variant="outline"><UsersRound className="size-4" />Étape de relance</Button></DialogTrigger><DialogContent><DialogHeader><DialogTitle>Étape de relance</DialogTitle><DialogDescription>{creance.resolvedTrackId.replace("TRACK_", "Parcours ")} · choisissez une étape valide.</DialogDescription></DialogHeader><Select value={step} onValueChange={setStep}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger><SelectContent>{creance.relanceProgress.steps.map((item) => <SelectItem key={item.stepIndex} value={String(item.stepIndex)}>Étape {item.stepIndex + 1} · J+{item.daysSinceCreation}</SelectItem>)}</SelectContent></Select><DialogFooter><Button onClick={() => stepMutation.mutate()} disabled={Number(step) === creance.relanceProgress.currentStepIndex || stepMutation.isPending}>Enregistrer</Button></DialogFooter></DialogContent></Dialog>}
  </div>;
}

const InteractionIcon = ({ type }: { type: InteractionType }) => type === "CALL" ? <Phone className="size-4 text-red-600" /> : type === "EMAIL" ? <Mail className="size-4 text-red-600" /> : <MessageSquareText className="size-4 text-red-600" />;

export function InteractionsPanel({ creanceId }: { creanceId: string }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<InteractionType>("CALL");
  const [notes, setNotes] = useState("");
  const [hasPromise, setHasPromise] = useState(false);
  const [promisedAmount, setPromisedAmount] = useState("");
  const [promisedDate, setPromisedDate] = useState("");
  const query = useQuery({ queryKey: ["interactions", creanceId], queryFn: () => listInteractions(creanceId) });
  const mutation = useMutation({
    mutationFn: () => createInteraction(creanceId, { type, notes: notes.trim(), ...(hasPromise ? { promisedAmount, promisedDate } : {}) }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["interactions", creanceId] }); refreshDossier(queryClient, creanceId); setOpen(false); setNotes(""); setHasPromise(false); setPromisedAmount(""); setPromisedDate(""); toast.success("Interaction ajoutée."); },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Échec de l’ajout."),
  });
  const valid = notes.trim().length > 0 && (!hasPromise || (Number(promisedAmount) > 0 && Boolean(promisedDate)));

  return <div><div className="flex items-center justify-between gap-3"><h2 className="font-semibold">Historique des interactions</h2><Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button variant="ghost" className="text-red-600 hover:text-red-700"><Plus className="size-4" />Ajouter</Button></DialogTrigger><DialogContent><DialogHeader><DialogTitle>Ajouter une interaction</DialogTitle><DialogDescription>Enregistrez un contact réel avec le client.</DialogDescription></DialogHeader><Select value={type} onValueChange={(value) => setType(value as InteractionType)}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger><SelectContent>{(Object.keys(INTERACTION_LABELS) as InteractionType[]).map((value) => <SelectItem key={value} value={value}>{INTERACTION_LABELS[value]}</SelectItem>)}</SelectContent></Select><Textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Notes de l’interaction" maxLength={2000} /><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={hasPromise} onChange={(event) => setHasPromise(event.target.checked)} />Promesse de paiement</label>{hasPromise && <div className="grid grid-cols-2 gap-3"><Input type="number" min="0.01" step="0.01" value={promisedAmount} onChange={(event) => setPromisedAmount(event.target.value)} placeholder="Montant DZD" /><Input type="date" value={promisedDate} onChange={(event) => setPromisedDate(event.target.value)} /></div>}<DialogFooter><Button onClick={() => mutation.mutate()} disabled={!valid || mutation.isPending}>Enregistrer</Button></DialogFooter></DialogContent></Dialog></div>
    {query.isLoading && <p className="mt-4 text-sm text-muted-foreground">Chargement…</p>}
    {query.isError && <p className="mt-4 text-sm text-destructive">{query.error instanceof Error ? query.error.message : "Impossible de charger les interactions."}</p>}
    {query.data?.items.length === 0 && <p className="mt-4 text-sm text-muted-foreground">Aucune interaction enregistrée.</p>}
    <div className="divide-y">{query.data?.items.map((item) => <div key={item.id} className="flex gap-3 py-4"><span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-red-50 dark:bg-red-950/40"><InteractionIcon type={item.type} /></span><div className="min-w-0 flex-1"><div className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{INTERACTION_LABELS[item.type]}</span><span className="text-xs text-muted-foreground">{formatDate(item.createdAt)}</span></div><p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{item.notes}</p>{item.promisedAmount && item.promisedDate && <div className="mt-3 inline-flex rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 font-mono text-sm font-semibold text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">{formatAmount(item.promisedAmount)} · {formatDate(item.promisedDate)}</div>}</div></div>)}</div>
  </div>;
}
