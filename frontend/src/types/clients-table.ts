import type { AccountDetail } from "@/types/account";
import type { ClientSummary } from "@/types/client";
import type { CreanceFull } from "@/types/creance";

/**
 * One row of the /clients table: a créance, backfilled with its client's fields (see
 * hooks/use-clients-by-ids.ts — the backend's GET /creances only embeds {id, displayName}, not
 * wilaya/address/type/registryNumber, so those are fetched per unique client id on the page).
 *
 * Fields not present anywhere in the backend today (see backend/backend-suggestions.md #7) are
 * typed `null` here and always rendered as "—" — never fabricated.
 */
export interface ClientTableRow {
  creance: CreanceFull;
  client: ClientSummary & { displayName?: string; birthdate?: string | null };
  account: AccountDetail & { accountSnapshotDeactDate?: string | null };
}
