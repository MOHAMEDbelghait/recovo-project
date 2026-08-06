import type { ValueTransformer } from "typeorm";

const pad = (value: number): string => String(value).padStart(2, "0");

/**
 * TypeORM hydrates `date` columns as "YYYY-MM-DD" strings and serialises them
 * using the server's *local* calendar components, which shifts a UTC-midnight
 * Date by a day on any host west of UTC. Both directions are pinned to UTC here
 * so a due date means the same calendar day regardless of server timezone, and
 * services always receive a real Date (rule 28).
 */
export const dateOnlyTransformer: ValueTransformer = {
  to: (value?: Date | string | null): string | null => {
    if (value === null || value === undefined) return null;
    const date = value instanceof Date ? value : new Date(value);
    return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
  },

  from: (value?: string | Date | null): Date | null => {
    if (value === null || value === undefined) return null;
    if (value instanceof Date) {
      // node-oracledb yields DATE as a local-time Date; read its calendar parts.
      return new Date(
        Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()),
      );
    }
    return new Date(`${value}T00:00:00.000Z`);
  },
};
