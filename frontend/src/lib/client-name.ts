interface ClientNameFields {
  type: "INDIVIDUAL" | "ORGANIZATION";
  lastName: string | null;
  firstName: string | null;
  organizationName: string | null;
  contactName: string | null;
  nameField1: string | null;
  nameField2: string | null;
}

/**
 * Splits a client into the two "Nom_Compte"/"Prenom_Compte" display columns, mirroring the same
 * precedence the backend's clientDisplayName.ts resolver uses: INDIVIDUAL uses last/first name,
 * a resolved ORGANIZATION uses organization/contact name, an unresolved one falls back to the raw
 * name fields rather than guessing (see backend/src/modules/billing-import — Cs_Group resolution).
 */
export const resolveNamePair = (client: ClientNameFields | undefined): [string, string] => {
  if (!client) return ["", ""];
  if (client.type === "INDIVIDUAL") return [client.lastName ?? "—", client.firstName ?? "—"];
  if (client.organizationName) return [client.organizationName, client.contactName ?? "—"];
  return [client.nameField1 ?? "—", client.nameField2 ?? "—"];
};
