import type { CreanceFull } from "@/types/creance";
import type { ClientDetail } from "@/types/client";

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
  client: ClientDetail | undefined; // undefined while the per-client backfill query is still loading
  // Spreadsheet columns with no backend field at all (all always null in V1 — kept typed for the column-picker).
  custActiveDate: null;
  custDeactDate: null;
  birthdate: null;
  commercial: null;
  totFacture: null;
  totFactureDp: null;
  totFactureCo: null;
  nbreFacturePayer: null;
  totalGc: null;
  referencesBl: null;
  csGroup: null;
}
