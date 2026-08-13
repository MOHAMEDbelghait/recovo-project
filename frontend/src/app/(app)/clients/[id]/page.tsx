"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { CreanceCard } from "@/components/creance/creance-card";
import { getClient } from "@/lib/api/clients";
import { MOCK_CLIENTS_BY_ID } from "@/lib/mock-clients-data";
import { resolveNamePair } from "@/lib/client-name";
import { formatAmount } from "@/lib/format";
import { useSession } from "@/lib/auth/session-context";
import { useLocale } from "@/lib/i18n/locale-context";
import { ApiError } from "@/types/api";
import type { ClientDetail } from "@/types/client";

export default function ClientDetailPage() {
  const { id } = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const focusedCreanceId = searchParams.get("creance");
  const { user } = useSession();
  const { t, isRtl } = useLocale();
  const BackIcon = isRtl ? ArrowRight : ArrowLeft;

  const clientQuery = useQuery({
    queryKey: ["client", id],
    queryFn: () => {
      const mockClient = process.env.NODE_ENV !== "production" ? MOCK_CLIENTS_BY_ID[id] : undefined;
      return mockClient ? Promise.resolve(mockClient) : getClient(id);
    },
  });

  // No manual click yet -> default to the ?creance= id from the URL, but only once it's confirmed
  // to actually belong to this client (never point at a stale/foreign id). A manual click always
  // wins over the URL default from then on.
  const [manualExpandedId, setManualExpandedId] = useState<string | null | undefined>(undefined);
  const defaultExpandedId = useMemo(() => {
    if (!clientQuery.data || !focusedCreanceId) return null;
    return clientQuery.data.creances.some((c) => c.id === focusedCreanceId) ? focusedCreanceId : null;
  }, [clientQuery.data, focusedCreanceId]);
  const expandedId = manualExpandedId !== undefined ? manualExpandedId : defaultExpandedId;

  return (
    <div className="space-y-4">
      <Link href="/clients" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <BackIcon className="size-4" />
        {t("clientDetail.backToClientDetails")}
      </Link>

      {clientQuery.isLoading && (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      )}

      {clientQuery.isError && (
        <Alert variant="destructive">
          <AlertTitle>{t("clientDetail.loadErrorTitle")}</AlertTitle>
          <AlertDescription>
            {clientQuery.error instanceof ApiError ? clientQuery.error.message : t("clientDetail.genericError")}
          </AlertDescription>
        </Alert>
      )}

      {clientQuery.data && (
        <>
          <ClientHeader client={clientQuery.data} />

          <div className="space-y-3">
            <h2 className="text-lg font-semibold">
              {t("clientDetail.accountsCount", { count: clientQuery.data.creances.length })}
            </h2>
            {clientQuery.data.creances.length === 0 && (
              <p className="text-sm text-muted-foreground">{t("clientDetail.noCreances")}</p>
            )}
            {clientQuery.data.creances.map((creance) => (
              <CreanceCard
                key={creance.id}
                creance={creance}
                clientId={id}
                role={user?.role}
                expanded={expandedId === creance.id}
                onToggle={() => setManualExpandedId(expandedId === creance.id ? null : creance.id)}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

const ClientHeader = ({ client }: { client: ClientDetail }) => {
  const { t } = useLocale();
  const [nom, prenom] = resolveNamePair(client);
  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">
            {nom} {prenom !== "—" && prenom}
          </h1>
          <div className="mt-1 flex flex-wrap gap-2">
            <Badge variant="outline">{client.type === "INDIVIDUAL" ? t("clients.individual") : t("clients.organization")}</Badge>
            {client.wilaya && <Badge variant="outline">{client.wilaya}</Badge>}
            {client.registryNumber && <Badge variant="outline">{client.registryNumber}</Badge>}
          </div>
          {client.address && <p className="mt-2 text-sm text-muted-foreground">{client.address}</p>}
        </div>
        <div className="text-end">
          <div className="text-xs text-muted-foreground">{t("clientDetail.totalOwed")}</div>
          <div className="text-2xl font-bold text-red-600">{formatAmount(client.computedTotal)}</div>
        </div>
      </div>
    </div>
  );
};
