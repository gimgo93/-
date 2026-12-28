import { coverageFor } from "./neighborhood.js?v=5";

const timeSignals = {
  "gg-firetf-20261026": { targetMonth: "2026-12" },
  "gg-physicalai-20261029": { activeFromMonth: "2026-03", activeThroughMonth: "2027-03" },
  "gg-bridge-20261028": { endedOn: "2026-10-19" },
  "gg-pocheon-feed-20260115": { historicalWindow: true },
  "gg-learning-20260118": { historicalWindow: true },
  "mois-130600": { eventOn: "2026-11-01" },
  "mois-130555": { activeFrom: "2026-10-29" },
};

function todayInSeoul(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function policyTimeRank(policy, today = todayInSeoul()) {
  const month = today.slice(0, 7);
  const dates = {
    ...(timeSignals[policy.reviewKey] || {}),
    ...(policy.timeSignals || {}),
    ...Object.fromEntries(["deadlineAt", "activeFrom", "activeUntil", "activeFromMonth", "activeThroughMonth", "targetMonth", "eventOn", "endedOn", "historicalWindow"]
      .filter((key) => policy[key] !== undefined).map((key) => [key, policy[key]])),
  };
  if (dates.deadlineAt) {
    const days = (Date.parse(dates.deadlineAt) - Date.parse(today)) / 86400000;
    if (days >= 0 && days <= 7) return 0;
    if (days > 7) return 1;
    return 5;
  }
  if (dates.activeFrom && dates.activeFrom <= today && (!dates.activeUntil || dates.activeUntil >= today)) return 1;
  if (dates.activeFrom && dates.activeFrom > today) return 2;
  if (dates.activeFromMonth && dates.activeThroughMonth && month >= dates.activeFromMonth && month <= dates.activeThroughMonth) return 1;
  if (dates.targetMonth) return dates.targetMonth >= month ? 2 : 5;
  if (dates.eventOn) return dates.eventOn >= today ? 2 : 5;
  if (dates.endedOn && dates.endedOn < today) return 5;
  if (dates.historicalWindow || policy.status === "완료 발표") return 5;
  return 3;
}

export function comparePolicies(a, b, neighborhood, newestFirst) {
  const relevance = (policy) => {
    if (!neighborhood) return 0;
    const coverage = coverageFor(policy, neighborhood);
    return !coverage ? 2 : coverage.startsWith("전국") ? 1 : 0;
  };
  return relevance(a) - relevance(b) ||
    policyTimeRank(a) - policyTimeRank(b) || newestFirst(a, b);
}
