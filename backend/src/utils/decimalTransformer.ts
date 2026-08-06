import { Decimal } from "decimal.js";
import type { ValueTransformer } from "typeorm";

/**
 * TypeORM hands back decimal columns as strings (and node-oracledb as numbers)
 * to avoid float drift. Money must never be coerced straight to a JS number, so
 * services always see a Decimal instance instead (rule 19).
 */
export const decimalTransformer: ValueTransformer = {
  to: (value?: Decimal | string | number | null): string | null =>
    value === null || value === undefined ? null : new Decimal(value).toFixed(2),

  from: (value?: string | number | null): Decimal | null =>
    value === null || value === undefined ? null : new Decimal(String(value)),
};
