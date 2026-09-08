/**
 * Shared helpers for building case-insensitive, partial-match search predicates
 * that are applied in the database query (rule 11).
 *
 * `!` is used as the LIKE escape character because it is unlikely to appear in
 * business names/identifiers and avoids backslash-escaping noise in the SQL
 * string. All user input is bound via query parameters; only the wildcarded,
 * escaped value ever reaches the parameter — never the raw SQL itself.
 */

const DEFAULT_ESCAPE_CHAR = "!";

export const escapeLikePattern = (value: string, escapeChar = DEFAULT_ESCAPE_CHAR): string => {
  if (escapeChar.length !== 1) {
    throw new Error("Escape character must be a single character");
  }
  // Escape the escape character first so it is not mistaken for a wildcard escape.
  const escapedEscape = value.replace(
    new RegExp(escapeChar.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"),
    `${escapeChar}${escapeChar}`,
  );
  return escapedEscape.replace(/%/g, `${escapeChar}%`).replace(/_/g, `${escapeChar}_`);
};

const likeTerm = (search: string, escapeChar = DEFAULT_ESCAPE_CHAR): string =>
  `%${escapeLikePattern(search, escapeChar)}%`;

const clientSearchFields = [
  "client.organizationName",
  "client.lastName",
  "client.firstName",
  "client.nameField1",
  "client.nameField2",
  "client.registryNumber",
] as const;

const clientFullNameSearchFields = [
  "client.lastName || ' ' || client.firstName",
  "client.firstName || ' ' || client.lastName",
  "client.nameField1 || ' ' || client.nameField2",
  "client.nameField2 || ' ' || client.nameField1",
] as const;

export const buildClientSearchPredicate = (
  search: string,
): [string, { search: string }] => {
  const term = likeTerm(search);
  const predicate = [...clientSearchFields, ...clientFullNameSearchFields]
    .map((field) => `UPPER(${field}) LIKE UPPER(:search) ESCAPE '!'`)
    .join(" OR ");
  return [`(${predicate})`, { search: term }];
};

const creanceSearchFields = [
  "account.custcode",
  "creance.reference",
  "client.organizationName",
  "client.lastName",
  "client.firstName",
  "client.nameField1",
  "client.nameField2",
  "client.registryNumber",
] as const;

export const buildCreanceSearchPredicate = (
  search: string,
): [string, { search: string }] => {
  const term = likeTerm(search);
  const predicate = [...creanceSearchFields, ...clientFullNameSearchFields]
    .map((field) => `UPPER(${field}) LIKE UPPER(:search) ESCAPE '!'`)
    .join(" OR ");
  return [`(${predicate})`, { search: term }];
};
