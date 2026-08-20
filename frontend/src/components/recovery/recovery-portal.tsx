"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Building2, ChevronDown, ChevronRight, FileText, Search, UserRound } from "lucide-react";
import { getAccount } from "@/lib/api/accounts";
import { getClient } from "@/lib/api/clients";
import { getCreance, listCreances } from "@/lib/api/creances";
import { listUsers } from "@/lib/api/users";
import { CreanceDocuments } from "@/components/creance/creance-documents";
import { CreanceActions, InteractionsPanel } from "@/components/recovery/creance-workflow";
import { resolveNamePair } from "@/lib/client-name";
import { formatAmount, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/auth/session-context";
import type { AccountCreanceItem } from "@/types/account";
import type { ClientCreanceItem } from "@/types/client";
import type { CreanceFull, CreanceStatus, RelanceActionLabel, RelanceActor, RelanceProgressStep } from "@/types/creance";
import { UserRole } from "@/types/user";

const STATUS: Record<CreanceStatus, { label: string; className: string }> = {
  PENDING: { label: "En attente", className: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300" },
  IN_PROGRESS: { label: "En cours", className: "bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300" },
  PROMISED: { label: "Promesse", className: "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300" },
  PAID: { label: "Payé", className: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300" },
  DISPUTED: { label: "Contesté", className: "bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300" },
  LEGAL: { label: "Juridique", className: "bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900" },
  UNRECOVERED: { label: "Irrécouvrable", className: "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300" },
};

const ACTION_LABELS: Record<RelanceActionLabel, string> = {
  COLLECT_DATA_DES: "Collecte des données",
  REMINDER_MAIL_CALL: "Mail / appel",
  REMINDER_MAIL_CALL_2: "2e mail / appel",
  REMINDER_LETTER: "Lettre de relance",
  REMINDER_LETTER_1: "1re lettre",
  REMINDER_LETTER_2: "2e lettre",
  REMINDER_SMS: "SMS",
  REMINDER_SMS_2: "2e SMS",
  INITIATE_AMICABLE_RECOVERY: "Recouvrement amiable",
  REFRESH_CONTACT_LIST: "Actualiser les contacts",
  NOTICE_SERVED_BY_BAILIFF: "Mise en demeure",
  LEGAL_ACTION: "Action judiciaire",
};

const ACTOR_LABELS: Record<RelanceActor, string> = {
  BDC: "BDC", ANEP: "ANEP", ALGERIE_POSTE: "Algérie Poste",
  COLLECTION_AGENCY: "Agence de recouvrement", LAWYER: "Avocat",
};

const Card = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <section className={cn("rounded-xl border bg-card p-5 shadow-sm shadow-slate-950/[0.02]", className)}>{children}</section>
);

const StatusPill = ({ status }: { status: CreanceStatus | null }) => status ? (
  <span className={cn("inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium", STATUS[status].className)}>
    <span className="size-1.5 rounded-full bg-current" />{STATUS[status].label}
  </span>
) : <span className="text-sm text-muted-foreground">—</span>;

const Metric = ({ label, value, accent }: { label: string; value: string; accent?: boolean }) => (
  <div className={cn("min-w-24 rounded-xl border bg-card px-4 py-3 text-center", accent && "border-red-600 bg-red-600 text-white")}>
    <div className={cn("text-[10px] font-semibold uppercase", accent ? "text-white/75" : "text-muted-foreground")}>{label}</div>
    <div className="mt-1 font-mono text-lg font-bold">{value}</div>
  </div>
);

const Info = ({ label, value }: { label: string; value: React.ReactNode }) => (
  <div><div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</div><div className="mt-1 text-sm font-medium">{value || "—"}</div></div>
);

const Loading = () => <div className="space-y-3">{[1, 2, 3, 4].map((item) => <div key={item} className="h-20 animate-pulse rounded-xl bg-muted" />)}</div>;
const ErrorState = ({ message = "Impossible de charger les données." }: { message?: string }) => <Card className="border-destructive/30 text-sm text-destructive">{message}</Card>;
const shortId = (id: string) => `CR-${id.slice(0, 8).toUpperCase()}`;
const assignedLabel = (id: string | null) => id ? `Agent ${id.slice(0, 6)}` : "Non assigné";

type NestedCreance = ClientCreanceItem | AccountCreanceItem;

function CreanceRows({ items, expandable = false }: { items: NestedCreance[]; expandable?: boolean }) {
  const [expanded, setExpanded] = useState<string | null>(null);
  return <Card className="overflow-hidden p-0">
    <div className="grid grid-cols-[1.25fr_1fr_1fr_1fr_1fr_24px] gap-3 border-b bg-muted/55 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
      <span>Dossier</span><span>Montant</span><span>Statut</span><span>Assigné</span><span>Synchro</span><span />
    </div>
    {items.length === 0 && <div className="p-10 text-center text-sm text-muted-foreground">Aucune créance.</div>}
    {items.map((item) => <div key={item.id} className="border-b last:border-0">
      <div className="grid grid-cols-[1.25fr_1fr_1fr_1fr_1fr_24px] items-center gap-3 px-4 py-3.5 hover:bg-red-50/50 dark:hover:bg-red-950/10">
        <Link href={`/creances/${item.id}`} className="font-mono text-sm font-semibold hover:text-red-600">{shortId(item.id)}</Link>
        <span className="font-mono text-sm font-semibold">{formatAmount(item.amount)}</span>
        <StatusPill status={item.status} />
        <span className="truncate text-sm">{assignedLabel(item.assignedUserId)}</span>
        <span className="text-sm text-muted-foreground">{formatDate(item.lastSyncedAt)}</span>
        {expandable ? <button onClick={() => setExpanded(expanded === item.id ? null : item.id)} aria-label="Afficher les détails"><ChevronDown className={cn("size-4 transition", expanded === item.id && "rotate-180")} /></button> : <Link href={`/creances/${item.id}`}><ChevronRight className="size-4 text-muted-foreground" /></Link>}
      </div>
      {expanded === item.id && <div className="flex items-center justify-between bg-muted/30 px-10 py-4 text-sm"><span className="text-muted-foreground">{item.unpaidInvoiceCount} facture(s) impayée(s)</span><Link href={`/creances/${item.id}`} className="rounded-lg bg-red-600 px-4 py-2 font-semibold text-white hover:bg-red-700">Ouvrir le dossier →</Link></div>}
    </div>)}
  </Card>;
}

export function ClientRecoveryPage() {
  const { id } = useParams<{ id: string }>();
  const query = useQuery({ queryKey: ["client", id], queryFn: () => getClient(id), enabled: Boolean(id) });
  if (query.isLoading) return <Loading />;
  if (!query.data) return <ErrorState message={query.error instanceof Error ? query.error.message : undefined} />;
  const client = query.data;
  const [name, secondary] = resolveNamePair(client);
  const displayName = [name, secondary === "—" ? "" : secondary].filter(Boolean).join(" ");
  return <div className="space-y-5">
    <div className="text-sm text-muted-foreground"><Link href="/clients" className="text-red-600 hover:underline">Clients</Link><span className="mx-2">›</span>{displayName}</div>
    <div className="flex flex-wrap items-start justify-between gap-5">
      <div className="flex items-center gap-3"><span className="flex size-12 items-center justify-center rounded-xl bg-red-600 text-lg font-bold text-white">{displayName.charAt(0)}</span><div><h1 className="text-2xl font-bold">{displayName}</h1><p className="mt-1 text-sm text-muted-foreground">{client.wilaya ?? "—"} · {client.registryNumber ?? (client.type === "INDIVIDUAL" ? "Particulier" : "—")} · UUID : {client.id}</p></div></div>
      <div className="flex flex-wrap gap-3"><Metric label="Total dû" value={formatAmount(client.computedTotal)} accent /><Metric label="Comptes" value={String(client.accounts.length)} /><Metric label="Créances" value={String(client.creances.length)} /></div>
    </div>
    <Card><div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-5"><Info label="Type" value={client.type === "ORGANIZATION" ? "Organisation" : "Particulier"} /><Info label="Contact" value={client.contactName ?? "—"} /><Info label="Wilaya" value={client.wilaya ?? "—"} /><Info label="Adresse" value={client.address ?? "—"} /><Info label="Créé le" value={formatDate(client.createdAt)} /></div></Card>
    <section><h2 className="mb-3 flex items-center gap-2 text-lg font-semibold"><Building2 className="size-5 text-red-600" />Comptes <span className="text-sm font-normal text-muted-foreground">{client.accounts.length}</span></h2><Card className="overflow-hidden p-0"><div className="grid grid-cols-[1.4fr_.8fr_1fr_1fr_28px] gap-3 border-b bg-muted/55 px-4 py-3 text-xs font-semibold uppercase text-muted-foreground"><span>Custcode</span><span>Créances</span><span>Total dû</span><span>Statut</span><span /></div>{client.accounts.map((account) => <Link key={account.id} href={`/accounts/${account.id}`} className="grid grid-cols-[1.4fr_.8fr_1fr_1fr_28px] items-center gap-3 border-b px-4 py-3.5 last:border-0 hover:bg-red-50/50 dark:hover:bg-red-950/10"><span className="font-mono text-sm font-semibold text-red-600">{account.custcode}</span><span>{account.creanceCount}</span><span className="font-mono font-semibold">{formatAmount(account.total)}</span><StatusPill status={account.status} /><ChevronRight className="size-4 text-muted-foreground" /></Link>)}</Card></section>
    <section><h2 className="mb-3 flex items-center gap-2 text-lg font-semibold"><FileText className="size-5 text-red-600" />Toutes les créances <span className="text-sm font-normal text-muted-foreground">{client.creances.length}</span></h2><CreanceRows items={client.creances} /></section>
  </div>;
}

export function AccountRecoveryPage() {
  const { id } = useParams<{ id: string }>();
  const query = useQuery({ queryKey: ["account", id], queryFn: () => getAccount(id), enabled: Boolean(id) });
  if (query.isLoading) return <Loading />;
  if (!query.data) return <ErrorState message={query.error instanceof Error ? query.error.message : undefined} />;
  const account = query.data;
  return <div className="space-y-5">
    <div className="text-sm text-muted-foreground"><Link href="/clients" className="text-red-600">Clients</Link><span className="mx-2">›</span><Link href={`/clients/${account.client.id}`} className="text-red-600">{account.client.displayName}</Link><span className="mx-2">›</span>{account.custcode}</div>
    <div className="flex flex-wrap items-center justify-between gap-4"><div className="flex items-center gap-3"><span className="flex size-11 items-center justify-center rounded-lg bg-red-600 font-bold text-white">A</span><div><h1 className="text-2xl font-bold">Compte {account.custcode}</h1><div className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">{account.client.displayName}<StatusPill status={account.status} /></div></div></div><div className="flex gap-3"><Metric label="Total dû" value={formatAmount(account.computedTotal)} accent /><Metric label="Créances" value={String(account.creanceCount)} /></div></div>
    <Card><div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4"><Info label="Custcode" value={account.custcode} /><Info label="Code commercial" value={account.commercialCode ?? "—"} /><Info label="Activation" value={formatDate(account.accountActiveDate)} /><Info label="Factures payées" value={account.paidInvoiceCount?.toString() ?? "—"} /></div></Card>
    <section><h2 className="mb-3 text-lg font-semibold">Créances du compte <span className="ms-2 text-sm font-normal text-muted-foreground">{account.creances.length}</span></h2><CreanceRows items={account.creances} expandable /></section>
  </div>;
}

const Timeline = ({ steps, nextPercent }: { steps: RelanceProgressStep[]; nextPercent: number | null }) => (
  <div className="mt-7 overflow-x-auto pb-2"><div className="relative grid min-w-[680px]" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(110px, 1fr))` }}>
    <span className="absolute inset-x-12 top-4 h-0.5 bg-red-200 dark:bg-red-950" />
    {steps.map((step) => <div key={step.stepIndex} className="relative z-10 px-2 text-center"><span className={cn("mx-auto flex size-8 items-center justify-center rounded-full border-2 text-xs font-bold", step.completed ? "border-red-600 bg-red-600 text-white" : "border-red-600 bg-card text-red-600")}>{step.completed && !step.isCurrent ? "✓" : step.stepIndex + 1}</span><div className="mt-2 text-xs font-semibold">{ACTION_LABELS[step.actionLabel]}</div><div className="mt-1 text-[10px] text-muted-foreground">J+{step.daysSinceCreation} · {ACTOR_LABELS[step.actor]}</div>{step.isCurrent && nextPercent !== null && <div className="mx-auto mt-2 h-1.5 max-w-20 overflow-hidden rounded-full bg-muted"><span className="block h-full bg-red-600" style={{ width: `${nextPercent}%` }} /></div>}</div>)}
  </div></div>
);

export function CreanceRecoveryPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useSession();
  const query = useQuery({ queryKey: ["creance", id], queryFn: () => getCreance(id), enabled: Boolean(id) });
  const usersQuery = useQuery({ queryKey: ["users", "dossier-agents"], queryFn: () => listUsers({ page: 1, limit: 100 }), enabled: user?.role === UserRole.ADMIN });
  if (query.isLoading) return <Loading />;
  if (!query.data) return <ErrorState message={query.error instanceof Error ? query.error.message : undefined} />;
  const item = query.data;
  const client = item.account?.client;
  const dossier = item.reference || shortId(item.id);
  const agentName = item.assignedUserId ? usersQuery.data?.items.find((entry) => entry.id === item.assignedUserId)?.username ?? assignedLabel(item.assignedUserId) : "Non assigné";
  return <div className="space-y-5">
    <div className="text-sm text-muted-foreground"><Link href={client ? `/clients/${client.id}` : "/clients"} className="text-red-600">{client?.displayName ?? "Clients"}</Link><span className="mx-2">›</span>{dossier}</div>
    <Card><div className="flex flex-wrap items-start justify-between gap-5"><div><div className="flex items-center gap-3"><h1 className="font-mono text-2xl font-bold">{dossier}</h1><StatusPill status={item.status} /></div><p className="mt-2 text-sm"><Link href={`/clients/${client?.id}`} className="font-medium text-red-600">{client?.displayName ?? "—"}</Link><span className="mx-2 text-muted-foreground">·</span><Link href={`/accounts/${item.account?.id}`} className="font-mono text-muted-foreground">{item.account?.custcode ?? "—"}</Link></p></div><div className="flex flex-wrap justify-end gap-2"><span className="h-fit rounded-full border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">{item.resolvedTrackId.replace("TRACK_", "Parcours ")}</span><CreanceActions creance={item} /></div></div><div className="mt-5 flex flex-wrap gap-3"><Metric label="Montant dû" value={formatAmount(item.amount)} accent /><Metric label="Factures impayées" value={String(item.unpaidInvoiceCount)} /><Metric label="Montant engagé" value={formatAmount(item.engagedAmount)} /><Metric label="Synchro" value={formatDate(item.lastSyncedAt)} /></div></Card>
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_300px]"><div className="space-y-5"><Card><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Progression de relance</h2><span className="text-xs text-muted-foreground">{item.relanceProgress.daysSinceCreation} jours depuis création</span></div><Timeline steps={item.relanceProgress.steps} nextPercent={item.relanceProgress.nextStep?.progressPercent ?? null} />{item.relanceProgress.nextStep && <div className="mt-5 rounded-lg border border-red-100 bg-red-50/60 p-3 text-sm dark:border-red-950 dark:bg-red-950/20"><span className="font-semibold">Prochaine étape :</span> {ACTION_LABELS[item.relanceProgress.nextStep.actionLabel]} · {ACTOR_LABELS[item.relanceProgress.nextStep.actor]} · dans {item.relanceProgress.nextStep.daysRemaining} jour(s)</div>}</Card><Card><InteractionsPanel creanceId={item.id} /></Card><Card><h2 className="mb-4 font-semibold">Documents</h2><CreanceDocuments creanceId={item.id} /></Card></div>
      <aside className="space-y-5"><Card><h2 className="font-semibold">Informations du dossier</h2><div className="mt-4 space-y-3"><Info label="Dossier" value={dossier} /><Info label="Client" value={client?.displayName ?? "—"} /><Info label="UUID client" value={client?.id ?? "—"} /><Info label="Compte" value={item.account?.custcode ?? "—"} /><Info label="Montant" value={formatAmount(item.amount)} /><Info label="Statut" value={STATUS[item.status].label} /><Info label="Créé le" value={formatDate(item.createdAt)} /><Info label="Dernière synchro" value={formatDate(item.lastSyncedAt)} /></div></Card><Card><h2 className="font-semibold">Assignation</h2><div className="mt-4 flex items-center gap-3"><span className="flex size-10 items-center justify-center rounded-full bg-red-600 font-semibold text-white">{agentName === "Non assigné" ? "?" : agentName.charAt(0).toUpperCase()}</span><div><div className="font-semibold">{agentName}</div><div className="text-xs text-muted-foreground">Agent de recouvrement</div></div></div></Card></aside></div>
  </div>;
}

export function CreancesRecoveryPage() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<CreanceStatus | "ALL">("ALL");
  const [assignedUserId, setAssignedUserId] = useState("");
  const [unassigned, setUnassigned] = useState(false);
  const queryParams = {
    page: 1,
    limit: 100,
    sortBy: "amount" as const,
    order: "desc" as const,
    status: status === "ALL" ? undefined : status,
    assignedUserId: unassigned ? undefined : assignedUserId || undefined,
    unassigned: unassigned || undefined,
  };
  const query = useQuery({ queryKey: ["creances", queryParams], queryFn: () => listCreances(queryParams) });
  const totalsQuery = useQuery({ queryKey: ["creances", "filter-counts"], queryFn: () => listCreances({ page: 1, limit: 100, sortBy: "amount", order: "desc" }) });
  const usersQuery = useQuery({ queryKey: ["users", "creance-filter"], queryFn: () => listUsers({ page: 1, limit: 100, sortBy: "username", order: "asc" }) });
  const rows = useMemo(() => (query.data?.items ?? []).filter((item) => `${item.reference ?? ""} ${item.id} ${item.account?.custcode ?? ""} ${item.account?.client.displayName ?? ""}`.toLowerCase().includes(search.toLowerCase())), [query.data, search]);
  if (query.isLoading) return <Loading />;
  if (!query.data) return <ErrorState message={query.error instanceof Error ? query.error.message : undefined} />;
  const allItems = totalsQuery.data?.items ?? query.data.items;
  const total = allItems.reduce((sum, item) => sum + Number(item.amount), 0);
  const statuses: Array<CreanceStatus | "ALL"> = ["ALL", ...Object.keys(STATUS) as CreanceStatus[]];
  return <div className="space-y-5"><div><h1 className="text-2xl font-bold">Créances</h1><p className="mt-1 text-sm text-muted-foreground">{totalsQuery.data?.pagination.total ?? query.data.pagination.total} créances · {formatAmount(String(total))} total</p></div>
    <div className="flex flex-wrap items-center gap-3"><label className="relative block w-full max-w-sm"><Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Référence, client, compte..." className="h-10 w-full rounded-lg border bg-background ps-9 pe-3 text-sm outline-none focus:border-red-500" /></label>
      <select aria-label="Filtrer par statut" value={status} onChange={(event) => setStatus(event.target.value as CreanceStatus | "ALL")} className="h-10 rounded-lg border bg-card px-3 text-sm"><option value="ALL">Tous les statuts</option>{(Object.keys(STATUS) as CreanceStatus[]).map((value) => <option key={value} value={value}>{STATUS[value].label}</option>)}</select>
      <select aria-label="Filtrer par agent" value={assignedUserId} disabled={unassigned} onChange={(event) => setAssignedUserId(event.target.value)} className="h-10 rounded-lg border bg-card px-3 text-sm disabled:opacity-50"><option value="">Tous les agents</option>{usersQuery.data?.items.map((user) => <option key={user.id} value={user.id}>{user.username}</option>)}</select>
      <button onClick={() => { setUnassigned((value) => !value); setAssignedUserId(""); }} className={cn("h-10 rounded-lg border px-4 text-sm", unassigned ? "border-red-600 bg-red-600 text-white" : "bg-card text-muted-foreground")}><UserRound className="me-2 inline size-4" />Non assignées</button>
    </div>
    <div className="flex flex-wrap gap-2">{statuses.map((value) => { const count = value === "ALL" ? (totalsQuery.data?.pagination.total ?? allItems.length) : allItems.filter((item) => item.status === value).length; return <button key={value} onClick={() => setStatus(value)} className={cn("rounded-full border px-3 py-1.5 text-xs font-medium", status === value ? "border-red-600 bg-red-600 text-white" : "bg-card hover:border-red-300")}>{value === "ALL" ? "Toutes" : STATUS[value].label}<span className="ms-1 opacity-70">{count}</span></button>; })}</div>
    <div className="text-end text-sm text-muted-foreground">{rows.length} résultat(s)</div>
    <Card className="overflow-hidden p-0"><div className="grid grid-cols-[1.4fr_1fr_1fr_1fr_1fr_1fr_24px] gap-3 border-b bg-muted/55 px-4 py-3 text-xs font-semibold uppercase text-muted-foreground"><span>Client</span><span>Dossier</span><span>Compte</span><span>Montant</span><span>Statut</span><span>Parcours</span><span /></div>{rows.length === 0 && <div className="p-10 text-center text-sm text-muted-foreground">Aucune créance ne correspond aux filtres.</div>}{rows.map((item: CreanceFull) => <Link href={`/creances/${item.id}`} key={item.id} className="grid grid-cols-[1.4fr_1fr_1fr_1fr_1fr_1fr_24px] items-center gap-3 border-b px-4 py-3.5 text-sm last:border-0 hover:bg-red-50/50 dark:hover:bg-red-950/10"><span className="truncate font-medium">{item.account?.client.displayName ?? "—"}</span><span className="font-mono font-semibold">{item.reference || shortId(item.id)}</span><span className="font-mono text-red-600">{item.account?.custcode ?? "—"}</span><span className="font-mono font-semibold">{formatAmount(item.amount)}</span><StatusPill status={item.status} /><span className="text-xs font-semibold text-muted-foreground">{item.resolvedTrackId.replace("TRACK_", "Parcours ")}</span><ChevronRight className="size-4 text-muted-foreground" /></Link>)}</Card></div>;
}
