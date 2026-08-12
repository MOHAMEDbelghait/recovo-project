/**
 * Static demo data for the /dashboard page — the backend has no dashboard/stats endpoints yet
 * (see backend/backend-suggestions.md #5). Every number here is hardcoded, not derived from any
 * real API call. "Class A/B/C" is not a concept that exists anywhere in the current data model
 * either — it mirrors the mockup pending a business decision on what it should actually mean.
 */
export const MOCK_DEBT_OVER_TIME = [
  { month: "Jan '27", amount: 92000 },
  { month: "Feb '27", amount: 95500 },
  { month: "Mar '27", amount: 98200 },
  { month: "Apr '27", amount: 101000 },
  { month: "May '27", amount: 104800 },
  { month: "Jun '27", amount: 108300 },
  { month: "Jul '27", amount: 110900 },
  { month: "Aug '27", amount: 112400 },
  { month: "Sep '27", amount: 114100 },
  { month: "Oct '27", amount: 115700 },
  { month: "Nov '27", amount: 117200 },
  { month: "Dec '27", amount: 118281 },
];

export const MOCK_DEBT_TOTAL = MOCK_DEBT_OVER_TIME[MOCK_DEBT_OVER_TIME.length - 1].amount;
export const MOCK_DEBT_TREND_PCT = 7.1;

export const MOCK_CLASS_DISTRIBUTION = [
  { key: "A", label: "Class A", count: 272, amount: 4081, color: "var(--chart-1)" },
  { key: "B", label: "Class B", count: 194, amount: 2819, color: "var(--chart-2)" },
  { key: "C", label: "Class C", count: 116, amount: 1336, color: "var(--chart-3)" },
];

export const MOCK_CLASS_TOTAL = MOCK_CLASS_DISTRIBUTION.reduce((sum, c) => sum + c.count, 0);
