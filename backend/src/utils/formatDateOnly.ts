/**
 * Serializes a date-only value to the public `YYYY-MM-DD` representation.
 *
 * The DB layer stores these fields as Oracle DATE columns via
 * `dateOnlyTransformer`, which hydrates them as UTC-midnight JS Date objects.
 * Without explicit formatting, `JSON.stringify` emits a full ISO timestamp
 * (`"2026-08-23T00:00:00.000Z"`) — but these fields are semantically calendar
 * dates, not instants. This helper pins the output to the UTC calendar
 * components so the public API returns `YYYY-MM-DD` regardless of server
 * timezone, matching the OpenAPI `format: date` contract (rule 28).
 *
 * `null` passes through unchanged so nullable date-only columns stay null in
 * the response rather than becoming a string.
 */
export const formatDateOnly = (value: Date | null | undefined): string | null => {
  if (value === null || value === undefined) return null;
  const year = value.getUTCFullYear();
  const month = String(value.getUTCMonth() + 1).padStart(2, "0");
  const day = String(value.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

/**
 * Same as `formatDateOnly` but for non-nullable date columns. Returns a
 * `string` (never `null`) so response types can declare the field as
 * non-nullable to match the entity's non-nullable column.
 */
export const formatDateOnlyRequired = (value: Date): string =>
  formatDateOnly(value) as string;
