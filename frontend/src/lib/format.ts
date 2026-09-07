/** Formats a decimal-string monetary amount (as returned by the backend, see rule on DecimalString) for display. */
export const formatAmount = (value: string | null | undefined): string => {
  if (value === null || value === undefined) return "—";
  const numeric = Number(value);
  if (Number.isNaN(numeric)) return "—";
  return `${numeric.toLocaleString("en-US", { maximumFractionDigits: 0 })} DZD`;
};

export const formatBytes = (bytes: number | null | undefined, locale = "en-US"): string => {
  if (bytes === null || bytes === undefined || bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(Math.floor(Math.log10(bytes) / 3), units.length - 1);
  const value = bytes / Math.pow(1024, i);
  return `${value.toLocaleString(locale, { maximumFractionDigits: i === 0 ? 0 : 2 })} ${units[i]}`;
};

export const formatDate = (value: string | null | undefined): string => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-CA"); // YYYY-MM-DD, matches the mockup's date format
};
