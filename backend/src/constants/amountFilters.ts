import { z } from "zod";

/**
 * Fixed preset thresholds for the "amount at least X" facet filter shared by
 * the clients and créances list endpoints (rule 32 — defined once, reused by
 * both, so the two lists can never drift onto different threshold sets).
 * This is a controlled set of filter buttons, not a free-form number input.
 */
export const AMOUNT_FILTER_THRESHOLDS = [100_000, 200_000, 500_000, 1_000_000] as const;

export type AmountFilterThreshold = (typeof AMOUNT_FILTER_THRESHOLDS)[number];

const THRESHOLD_LIST = AMOUNT_FILTER_THRESHOLDS.join(", ");

/**
 * Query-param schema for `minAmount` — coerces the incoming string to a
 * number and rejects anything outside the fixed preset list above.
 */
export const minAmountThresholdSchema = z.coerce
  .number()
  .refine(
    (value): value is AmountFilterThreshold =>
      (AMOUNT_FILTER_THRESHOLDS as readonly number[]).includes(value),
    { message: `minAmount must be one of: ${THRESHOLD_LIST}` },
  )
  .optional();

/**
 * Query-param schema for `maxAmount` — same fixed preset list as `minAmount`,
 * used as the upper bound of the amount range on `GET /clients` and `GET /creances`.
 */
export const maxAmountThresholdSchema = z.coerce
  .number()
  .refine(
    (value): value is AmountFilterThreshold =>
      (AMOUNT_FILTER_THRESHOLDS as readonly number[]).includes(value),
    { message: `maxAmount must be one of: ${THRESHOLD_LIST}` },
  )
  .optional();
