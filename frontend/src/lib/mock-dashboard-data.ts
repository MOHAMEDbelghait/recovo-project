/** Static presentation data until the backend exposes dashboard aggregates. */
export const DASHBOARD_KPIS = [
  { key: "total", value: "5 465 000 DA", tone: "red", icon: "📋" },
  { key: "overdue", value: "1 480 000 DA", tone: "red", icon: "⚠" },
  { key: "promises", value: "620 000 DA", tone: "amber", icon: "🤝" },
  { key: "active", value: "128", tone: "slate", icon: "📁" },
] as const;

export const DASHBOARD_RECOVERY_TREND = [
  { month: "Jan", ongoing: 3250000, recovered: 780000, promised: 210000, newCases: 22, activeCases: 91, resolvedCases: 12, unassigned: 14, paid: 8, legal: 3, writtenOff: 1 },
  { month: "Feb", ongoing: 3820000, recovered: 1180000, promised: 280000, newCases: 27, activeCases: 98, resolvedCases: 18, unassigned: 12, paid: 12, legal: 4, writtenOff: 2 },
  { month: "Mar", ongoing: 4300000, recovered: 1680000, promised: 350000, newCases: 31, activeCases: 105, resolvedCases: 24, unassigned: 11, paid: 17, legal: 5, writtenOff: 2 },
  { month: "Apr", ongoing: 4680000, recovered: 2110000, promised: 410000, newCases: 29, activeCases: 109, resolvedCases: 30, unassigned: 9, paid: 21, legal: 6, writtenOff: 3 },
  { month: "May", ongoing: 5050000, recovered: 2520000, promised: 470000, newCases: 34, activeCases: 116, resolvedCases: 37, unassigned: 8, paid: 26, legal: 7, writtenOff: 4 },
  { month: "Jun", ongoing: 5280000, recovered: 2810000, promised: 530000, newCases: 30, activeCases: 120, resolvedCases: 44, unassigned: 8, paid: 31, legal: 8, writtenOff: 5 },
  { month: "Jul", ongoing: 5420000, recovered: 3060000, promised: 580000, newCases: 33, activeCases: 124, resolvedCases: 51, unassigned: 7, paid: 36, legal: 9, writtenOff: 6 },
  { month: "Aug", ongoing: 5465000, recovered: 3240000, promised: 620000, newCases: 28, activeCases: 128, resolvedCases: 58, unassigned: 7, paid: 42, legal: 10, writtenOff: 6 },
] as const;

export const DASHBOARD_STATUS_DISTRIBUTION = [
  { key: "IN_PROGRESS", percent: 32.9, amount: "1 800k DA", color: "#3b82f6" },
  { key: "PENDING", percent: 18, amount: "985k DA", color: "#9ca3af" },
  { key: "PROMISED", percent: 11.3, amount: "620k DA", color: "#f59e0b" },
  { key: "DISPUTED", percent: 11, amount: "600k DA", color: "#f97316" },
  { key: "LEGAL", percent: 13.4, amount: "730k DA", color: "#334155" },
  { key: "UNRECOVERED", percent: 13.4, amount: "730k DA", color: "#ef4444" },
] as const;

export const DASHBOARD_TODAY_ACTIONS = [
  { icon: "⚖", count: 3, key: "legalEscalations", urgent: true }, { icon: "⏰", count: 12, key: "overduePromises", urgent: true },
  { icon: "☎", count: 18, key: "plannedCalls", urgent: false }, { icon: "♟", count: 7, key: "unassignedFiles", urgent: false },
  { icon: "🚙", count: 5, key: "fieldVisits", urgent: false },
] as const;

export const DASHBOARD_UPCOMING_PROMISES = [
  { client: "GROUPE MAGHREB SERVICES", reference: "BL-2025-1204", amount: "290 000 DA", date: "15 août 2026", agent: "Amira", initials: "AR", color: "#2563eb", overdue: true },
  { client: "ETS BENALI IMPORT-EXPORT", reference: "BL-2025-0712", amount: "120 000 DA", date: "10 août 2026", agent: "Mounib", initials: "MA", color: "#9333ea", overdue: true },
  { client: "SARL TECHNO DISTRIBUTION", reference: "BL-2026-0042", amount: "150 000 DA", date: "25 août 2026", agent: "Mounib", initials: "MA", color: "#9333ea", overdue: false },
  { client: "SARL TECHNO DISTRIBUTION", reference: "BL-2026-0123", amount: "180 000 DA", date: "30 août 2026", agent: "Sarah", initials: "SK", color: "#059669", overdue: false },
  { client: "SARL BATI-CONSTRUCT", reference: "BL-2026-0901", amount: "80 000 DA", date: "5 sept. 2026", agent: "Amira", initials: "AR", color: "#2563eb", overdue: false },
] as const;

export const DASHBOARD_RECENT_ACTIVITY = [
  { initials: "MA", name: "Mounib", channel: "call", reference: "BL-2026-0042", key: "promiseConfirmed", badge: "PROMISED", time: "2h", color: "#9333ea" },
  { initials: "SY", name: "System", channel: "sms", reference: "BL-2026-0087", key: "automaticReminder", badge: "AUTOMATIC", time: "3h", color: "#64748b" },
  { initials: "SK", name: "Sarah", channel: "email", reference: "BL-2026-0310", key: "formalNotice", badge: "REMINDER", time: "5h", color: "#059669" },
  { initials: "MA", name: "Mounib", channel: "call", reference: "BL-2026-0001", key: "partialPromise", badge: "PROMISED", time: "6h", color: "#9333ea" },
  { initials: "SY", name: "System", channel: "assignment", reference: "BL-2026-0634", key: "unassignedWarning", badge: "ATTENTION", time: "8h", color: "#64748b" },
  { initials: "AR", name: "Amira", channel: "legalAction", reference: "BL-2025-0892", key: "sentToLegal", badge: "LEGAL", time: "yesterday1800", color: "#2563eb" },
] as const;
