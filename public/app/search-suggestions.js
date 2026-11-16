const groups = [
  ["돌봄", ["복지", "어르신", "아동", "양육"]],
  ["청년", ["일자리", "취업", "주거"]],
  ["버스", ["교통", "대중교통", "배차"]],
  ["교통", ["버스", "이동", "통학"]],
  ["감염병", ["방역", "보건", "의료"]],
  ["산불", ["산림", "소나무", "방제"]],
  ["세금", ["지원", "소상공인", "자영업"]],
  ["교육", ["학습", "학교", "청년"]],
  ["재난", ["안전", "소방", "돌봄"]],
];

export function relatedSearchTerms(query) {
  const normalized = String(query || "").toLowerCase().replace(/\s+/g, "");
  if (normalized.length < 2) return [];
  const matches = groups.filter(([term, related]) =>
    [term, ...related].some((value) => normalized.includes(value.replace(/\s+/g, "").toLowerCase())),
  );
  return [...new Set(matches.flatMap(([, related]) => related))]
    .filter((term) => !normalized.includes(term.toLowerCase()))
    .slice(0, 4);
}
