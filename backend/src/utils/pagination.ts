import type { Response } from "express";
import { z } from "zod";

export const DEFAULT_PAGE = 1;
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

export type SortOrder = "asc" | "desc";

/**
 * Shared page/limit schema fragment (rule 10): coerced from string query
 * params, clamped to sane bounds rather than rejected, with the project's
 * standard defaults. Reused by every list endpoint so they can't drift.
 *
 * `.catch(default)` handles non-numeric input like "abc" (coerce → NaN →
 * int fails → fallback), while `.transform()` clamps out-of-range numeric
 * values like "500" or "-5" — matching the "clamp not reject" behavior the
 * creances list already used.
 */
export const pageSizeSchema = z.object({
  page: z.coerce
    .number()
    .int()
    .catch(DEFAULT_PAGE)
    .transform((val) => Math.max(DEFAULT_PAGE, val))
    .default(DEFAULT_PAGE),
  limit: z.coerce
    .number()
    .int()
    .catch(DEFAULT_PAGE_SIZE)
    .transform((val) => Math.max(1, Math.min(MAX_PAGE_SIZE, val)))
    .default(DEFAULT_PAGE_SIZE),
});

export type PageSize = z.infer<typeof pageSizeSchema>;

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

export const buildPaginationMeta = (page: number, limit: number, total: number): PaginationMeta => {
  const totalPages = Math.ceil(total / limit);
  return {
    page,
    limit,
    total,
    totalPages,
    hasNext: page < totalPages,
    hasPrevious: page > 1,
  };
};

/**
 * Sends the project's standard paginated list response (rule 10 shape) so the
 * three list controllers don't each inline the same `Math.ceil` + JSON shape.
 */
export const sendPaginated = <T>(
  res: Response,
  items: T[],
  page: number,
  limit: number,
  total: number,
): void => {
  res.status(200).json({
    success: true,
    data: items,
    pagination: buildPaginationMeta(page, limit, total),
  });
};
