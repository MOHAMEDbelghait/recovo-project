import type { Client } from "../entities/Client.js";

export type ClientNameFields = Pick<
  Client,
  | "type"
  | "lastName"
  | "firstName"
  | "organizationName"
  | "contactName"
  | "nameField1"
  | "nameField2"
>;

const joinNonEmpty = (...parts: (string | null)[]): string =>
  parts
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" ");

/**
 * Single source of truth for rendering a client's human-readable name,
 * mirroring which columns the billing import fills per client type
 * (buildClientFields in billing-import.service.ts):
 * - INDIVIDUAL rows carry lastName/firstName;
 * - resolved ORGANIZATION rows carry organizationName (contactName is the
 *   person at the org, not the org itself, so it is never the header);
 * - unresolved ORGANIZATION rows (HYBRID/TEST/unknown Cs_Group) keep both
 *   raw columns — shown together since neither is reliably the org name.
 */
export const resolveClientDisplayName = (client: ClientNameFields): string => {
  if (client.type === "INDIVIDUAL") {
    return joinNonEmpty(client.lastName, client.firstName);
  }
  return client.organizationName?.trim() || joinNonEmpty(client.nameField1, client.nameField2);
};
