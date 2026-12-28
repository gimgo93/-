import {newestFirst,regionPolicies,isNotice,typeLabel,rowProvince,matchesSearch,nationalDirectory,visibleNotices} from "./discovery.js?v=1";
import { setupNeighborhood } from "./neighborhood-ui.js?v=14";
import { coverageFor } from "./neighborhood.js?v=5";
import { relatedSearchTerms } from "./search-suggestions.js?v=1";
import { comparePolicies } from "./policy-ranking.js?v=2";
const $ = (s) => document.querySelector(s);
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const prose = (v) => esc(String(v ?? "").replace(/(?<=[가-힣])\.(?=\s|$)/g, ""));
const icon = (name) =>
  `<svg class="icon" aria-hidden="true"><use href="/app/icons.svg#${name}"></use></svg>`;
const date = (v) =>
  v
    ? new Intl.DateTimeFormat("ko-KR", {
        year: "numeric",
        month: "short",
        day: "numeric",
        timeZone: "Asia/Seoul",
      }).format(new Date(v))
    : "원문 확인";
const categoryIcon = {
  환경: "leaf",
  교통: "bus",
  의료: "heart-pulse",
  복지: "hand-heart",
  생활안전: "shield-check",
  교육: "users",
  "산업·일자리": "shapes",
  시민참여: "messages-square",
};
const badge = (p) => `<span class="badge">${esc(p.category)}</span>`;
const outLink = (url, label, cls = "") =>
  `<a class="${cls}" href="${esc(url)}" target="_blank" rel="noopener">${label}</a>`;
const views = ["discover", "map", "compare", "opinions", "sources", "write"];
const params = new URLSearchParams(location.search);
let stored = [];
try {
  stored = JSON.parse(localStorage.getItem("moa.policy.saved.v2") || "[]");
} catch {}
const state = {
  view: views.includes(params.get("view")) ? params.get("view") : "discover",
  search: params.get("search") || "",
  category: params.get("category") || "all",
  region: params.get("region") || "all",
  catalog: null,
  error: "",
  saved: new Set(Array.isArray(stored) ? stored : []),
  selected: params.get("policy") || null,
  feedback: null,
  feedbackError: "",
  latestNotices: null,
  support:null,
  latestLoading: false,
  latestRequestId: 0,
  localSearch: "",
  localLimit: 12,
  extraPolicy: null,
  feed: null,
  feedLoading: false,
  requestId: crypto.randomUUID(),
  receipt: null,
};
let map = null,
  toastTimer;
let localOnly = !(state.view === "map" && state.selected?.startsWith("area:"));
const neighborhood = setupNeighborhood({
  onChange: () => {
    state.support=null;
    directoryProvince="";
    directorySort="newest";
    searchType="all";
    state.localSearch="";
    state.localLimit=12;
    localOnly = true;
    if (state.view === "write") {state.latestNotices=null;loadLatestNotices();return;}
    state.region = "all";
    state.search = "";
    state.category = "all";
    state.selected = null;
    if(state.view==="map"){
      state.latestNotices=null;
      sync(true);
      render();
      loadLatestNotices();
      return;
    }
    state.view = "discover";
    state.latestNotices = null;
    sync(true);
    render();
    loadLatestNotices();
  },
});
function neighborhoodScope() {
  const n = neighborhood.current;
  return n
    ? '<div class="local-scope"><span><strong>' +
        esc(n.town) +
        '</strong> 관련 정책 / 원문 적용 범위 기준</span><button class="text-button" data-action="toggle-local">' +
        (localOnly ? "전체 정책 보기" : "우리 동네 기준으로 보기") +
        "</button></div>"
    : "";
}
function toast(message) {
  $("#toast").textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("#toast").textContent = ""), 3500);
}
function policies() {
  return state.catalog?.policies || [];
}
const inNeighborhood = (p) =>
  !neighborhood.current || !localOnly || !!coverageFor(p, neighborhood.current);
const policyMatches = matchesSearch;
function filtered() {
  const q = state.search.trim().toLowerCase();
  return policies()
    .filter(
      (p) =>
        inNeighborhood(p) &&
        (state.category === "all" || p.category === state.category) &&
        (state.region === "all" ||
          (state.region === "nationwide"
            ? p.geographyType === "nationwide"
            : p.region.includes(state.region))) &&
        policyMatches(p, q),
    )
    .sort((a, b) => comparePolicies(a, b, neighborhood.current, newestFirst));
}
function sync(push = false) {
  const p = new URLSearchParams({ view: state.view });
  if (state.search) p.set("search", state.search);
  if (state.category !== "all") p.set("category", state.category);
  if (state.region !== "all") p.set("region", state.region);
  if (state.selected && ["map", "write"].includes(state.view))
    p.set("policy", state.selected);
  history[push ? "pushState" : "replaceState"](null, "", `/app/?${p}`);
}
function save(id) {
  if (state.saved.has(id)) {state.saved.delete(id);savedNotices.delete(id);}
  else {
    if (state.saved.size >= 4)
      return toast("최대 4개 정책을 비교할 수 있어요");
    state.saved.add(id);
    if(id.startsWith("local-")) {
      const item=allNotices().find(p=>p.id===id);
      if(item) savedNotices.set(id,item);
    }
  }
  try {
    localStorage.setItem(
      "moa.policy.saved.v2",
      JSON.stringify([...state.saved]),
    );
  } catch {}
  render();
  toast(
    state.saved.has(id) ? "비교 목록에 담았습니다" : "비교 목록에서 뺐습니다",
  );
}
function filters() {
  const suggestions = relatedSearchTerms(state.search);
  return `${neighborhoodScope()}<div class="filters"><label class="search-label" for="policy-search">정책·지역 검색<input id="policy-search" type="search" placeholder="예: 가평, 교통, 돌봄, 감염병" value="${esc(state.search)}" autocomplete="off"></label><label for="category-filter">분야<select id="category-filter"><option value="all">모든 분야</option>${[
    ...new Set(policies().map((p) => p.category)),
  ]
    .sort()
    .map(
      (v) =>
        `<option ${state.category === v ? "selected" : ""}>${esc(v)}</option>`,
    )
    .join(
      "",
    )}</select></label><label for="region-filter">적용 지역<select id="region-filter">${[
    ["all", "모든 지역"],
    ...[...new Set(policies().filter(p=>p.province).map(p=>p.province))].sort((a,b)=>a.localeCompare(b,"ko")).map(province=>[province,province]),
    ["nationwide", "전국 정책"],
  ]
    .map(
      ([value, label]) =>
        `<option value="${value}" ${state.region === value ? "selected" : ""}>${label}</option>`,
    )
    .join("")}</select></label>${suggestions.length ? `<div class="related-search" aria-label="관련 검색어"><span>함께 찾기</span>${suggestions.map((term) => `<button type="button" data-search-term="${esc(term)}">${esc(term)}</button>`).join("")}</div>` : ""}</div>`;
}
const tones = { 경영:"urban", 금융:"economy", 기술:"culture", 창업:"env", 내수:"economy", 수출:"culture", 인력:"welfare", 환경:"env", 의료:"health", 교통:"culture", 복지:"welfare", "산업·일자리":"economy", 교육:"urban" };
let directoryProvince="",directorySort="newest",searchType="all";
const savedNotices = new Map();
const allNotices = () => [...new Map([...(state.catalog.localNotices || []), ...savedNotices.values(), ...(state.latestNotices?.items || [])].map(p=>[p.id,p])).values()];
function comparisonRows() {
  return [...policies(), ...allNotices().filter(p=>state.saved.has(p.id)).map(p=>({
    ...p, category:"입법예고", status:noticeStatus(p), summary:p.summary||[p.action,p.department,p.reference].filter(Boolean).join(" · "),
    audience:"원문에서 확인", statusNote:p.period?"예고기간 "+p.period:"의견 제출 기간과 시행일은 원문에서 확인", reviewedAt:"—", locations:[]
  }))].filter(p=>state.saved.has(p.id));
}
function noticeStatus(p){
  if(!p.period)return "입법예고";
  const today=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  const [start,end]=p.period.split(" ~ ");
  return today>end?"예고 종료":today<start?"예고 예정":"예고 기간 중";
}
function cardFacts(p){
  const lines=isNotice(p)?[["담당",p.department],["예고기간",p.period]]:
    p.kind==="support"?[["대상",p.overview?p.audience:null],["지원",p.overview?p.summary:null],["신청기간",p.period]]:[];
  return lines.filter(([,v])=>v).map(([k,v])=>`<p class="source-fact"><b>${k}</b><span>${prose(v)}</span></p>`).join("");
}
function card(p) {
  const notice = p.id.startsWith("local-"), saved = state.saved.has(p.id);
  const pin = p.mapArea ? noticeMapId(p.mapArea) : !notice && p.locations.length && p.id;
  return `<article class="policy-card${notice?" local-notice":""}">
    <div class="card-top"><div class="card-meta-top"><span class="card-region">${esc(p.mapArea?.label||p.region)}</span>
      <span class="card-date">${p.kind==="support"?"등록 ":notice?"공고 ":""}${esc(p.publishedAt.slice(0,10))}</span></div>
      <h3 class="card-title"><button data-detail="${esc(p.id)}">${esc(p.title)}</button></h3>
      ${cardFacts(p)}
      <div class="card-pills"><span class="status-pill ${notice&&noticeStatus(p)==="예고 종료"?"period-ended":"status-open"}">${esc(notice?noticeStatus(p):p.status)}</span>${notice&&p.action?`<span class="cat-pill cat-urban">${esc(p.action)}</span>`:""}
      ${notice?"":`<span class="cat-pill cat-${tones[p.category]||"other"}">${esc(p.category)}</span>`}</div>
    </div><div class="card-actions">
      <button class="action-btn" data-detail="${esc(p.id)}">상세</button>
      <button class="action-btn${saved?" is-compared":""}" aria-pressed="${saved}" data-save="${esc(p.id)}"><span class="check-circle"></span>${saved?"비교 담음":"비교 담기"}</button>
      ${pin?`<button class="action-btn" data-map="${esc(pin)}">지도</button>`:notice?`<button class="action-btn" data-write="${esc(p.id)}">의견 남기기</button>`:`<button class="action-btn" data-detail="${esc(p.id)}">적용 범위</button>`}
    </div></article>`;
}
function featured(){
  const current=state.support?.items;
  if(!current?.length) return regionPolicies(policies(),neighborhood.current);
  const home=neighborhood.current;
  const ranked=[...current].sort((a,b)=>
    (home?Number(!!b.district)-Number(!!a.district):0)||newestFirst(a,b));
  const localReviewed=home?policies().filter(p=>!p.kind&&coverageFor(p,home).startsWith("같은")):[];
  const first=ranked.filter(p=>home && p.district);
  const rest=ranked.filter(p=>!home||!p.district);
  const picks=[...first,...localReviewed,...rest];
  return [...new Map([...picks,...regionPolicies(policies(),home)].map(p=>[p.id,p])).values()].slice(0,4);
}
function currentNotices(){
  return visibleNotices(state.latestNotices,state.catalog.localNotices,neighborhood.current);
}
const sectionLinks=[
  ["reviewed-heading","지역 정책"],["more-heading","지역 입법 예고"],["search-heading","전국 목록"]
];
function supportLabel(){
  const data=state.support;
  if(!data)return "저장 자료";
  const when=new Intl.DateTimeFormat("ko-KR",{timeZone:"Asia/Seoul",month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).format(new Date(data.fetchedAt)).replace(/(\d+)\. (\d+)\. /,"$1월 $2일 ");
  const stale=data.sources?.filter(p=>p.status==="stale").map(p=>p.area).join(" · ");
  const label=data.status==="stale"?"연결 지연 · 저장 자료":data.status==="partial"?esc(stale)+" 조회 지연 · 일부 저장 자료":!data.items.length?"일치하는 최신 공고 없음 · 저장 자료":"기업마당";
  return label+" · "+when+" 확인"+(data.status==="live" && data.items.length && data.items.length<4?" · 기존 자료 포함":"");
}
function supportGrid(){
  return featured().map(card).join("")||'<p class="blank">이 지역에서 확인한 정책이 없어요</p>';
}
function mergeSupport(items){
  const merged=new Map(policies().map(p=>[p.id,p]));
  for(const p of items) merged.set(p.id,p);
  state.catalog.policies=[...merged.values()];
}
function discover(){
  const home=neighborhood.current;
  $("#region-options").innerHTML=home?"":'<button class="chip-btn" data-neighborhood="open">동네 선택</button>';
  const reviewed=`<section class="section-block" aria-labelledby="reviewed-heading">
    <div class="section-header"><div class="section-title-wrap"><h2 tabindex="-1" class="section-title" id="reviewed-heading">지역 정책</h2>
    <span class="section-sub">${home ? esc(home.district)+" · "+esc(home.province)+" 소관" : "전국 지역별 공고"}</span></div>
    <div class="policy-tools"><button class="refresh-btn" data-action="refresh-local-notices" ${state.latestLoading?"disabled":""}><span>새로 확인</span></button>
    <button class="chip-btn explore-region" data-action="region-list">${home?"시·도 정책 더 보기":"정책 더 보기"}</button></div></div>
    <div role="status" class="section-sub" id="support-status">${supportLabel()}</div>
    <div class="policy-grid" id="reviewedGrid">${supportGrid()}</div>
  </section>`;

  const latest = `    <section class="section-block" aria-labelledby="more-heading">
      <div class="section-header">
        <div class="section-title-wrap">
          <h2 tabindex="-1" class="section-title" id="more-heading">지역 입법 예고</h2>
          <span class="section-sub" id="latest-label" role="status">${latestLabel()}</span>
        </div>
        <button type="button" class="refresh-btn" data-action="refresh-local-notices" ${state.latestLoading?"disabled":""}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21 12a9 9 0 1 1-2.64-6.36"/>
            <polyline points="21 3 21 9 15 9"/>
          </svg>
          <span>새로 확인</span>
        </button>
      </div><div id="latest-notice-list">${latestNoticeList()}</div></section>`;
  return `<div class="section-shortcuts" aria-label="목록 바로가기">${sectionLinks.map(([id,title])=>`<button class="chip-btn" data-action="jump" data-target="${id}">${title}</button>`).join("")}</div>`+
    reviewed+latest+`<section class="section-block" aria-labelledby="search-heading">
      <div class="section-header"><h2 class="section-title" tabindex="-1" id="search-heading">전국 정책 &amp; 입법예고 목록</h2></div>
      <div class="search-panel">
        <div class="search-tabs" role="tablist">
          <button type="button" class="search-tab ${searchType==="all"?"is-active":""}" role="tab" aria-selected="${searchType==="all"}" data-action="tab" data-tab="all">통합검색</button>
          <button type="button" class="search-tab ${searchType==="policy"?"is-active":""}" role="tab" aria-selected="${searchType==="policy"}" data-action="tab" data-tab="policy">정책</button>
          <button type="button" class="search-tab ${searchType==="notice"?"is-active":""}" role="tab" aria-selected="${searchType==="notice"}" data-action="tab" data-tab="notice">입법예고</button>
        </div>

        <form class="search-form" id="searchForm">
          <input type="search" class="search-input" id="local-notice-search" value="${esc(state.localSearch)}" placeholder="지역, 정책명, 공고번호 검색" aria-label="정책 및 입법예고 검색어 입력">
          <button type="submit" class="search-submit" aria-label="검색">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7"/>
              <line x1="20" y1="20" x2="16.65" y2="16.65"/>
            </svg>
          </button>
        </form>
        ${directoryControls()}
      </div><div id="local-notice-list">${localNoticeList()}</div></section>`;
}

function empty(
  title = "아직 표시할 자료가 없어요",
  text = "확인된 자료가 들어오면 여기에 표시합니다",
) {
  return `<section class="empty-state"><h2>${title}</h2><p>${text}</p></section>`;
}
function mapNotices() {
  const q = state.search.trim().toLowerCase().replace(/\s+/g, "");
  const home = neighborhood.current;
  const groups = new Map();
  for (const notice of [...allNotices(),...policies().filter(p=>p.kind==="support")]) {
    const area = notice.mapArea;
    if (!area || (state.category!=="all"&&notice.category!==state.category)) continue;
    if (state.region !== "all" && !area.label.includes(state.region)) continue;
    if (home && localOnly &&
      (home.province !== area.province || (area.district &&
        !home.district.replace(/\s+/g, "").startsWith(area.district.replace(/\s+/g, ""))))) continue;
    if(q && !matchesSearch(notice,state.search)) continue;
    const id = noticeMapId(area);
    if (!groups.has(id)) groups.set(id, { ...area, id, notices: [] });
    groups.get(id).notices.push(notice);
  }
  return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label, "ko"));
}
function noticeMapId(area) {
  return "area:" + area.label;
}
function mapData() {
  const rows = filtered().filter((p) => p.locations.length);
  const groups = mapNotices();
  const area = groups.find((g) => g.id === state.selected);
  const policy = rows.find((p) => p.id === state.selected);
  return { rows, groups, area, policy };
}
function mapDetail(p) {
  if (!p) return "<p>지도에서 지역이나 정책을 선택해 주세요</p>";
  return `${badge(p)}<h2>${esc(p.title)}</h2><p>${prose(p.summary)}</p><p><strong>원문이 설명한 지역</strong> ${esc(p.region)}</p><p class="small">${prose(p.locationEvidence)}</p><div class="button-row"><button class="button compact" data-detail="${p.id}">근거·위치 기준 보기</button><button class="button compact" data-save="${p.id}" aria-pressed="${state.saved.has(p.id)}">${state.saved.has(p.id) ? "✓ 비교에 담음" : "비교에 담기"}</button></div>`;
}
function areaDetail(area) {
  const support=area.notices.filter(p=>p.kind==="support");
  const notices=area.notices.filter(isNotice);
  return `<h2>${esc(area.label)}</h2><p class="small">지자체 대표 위치 · 실제 사업 위치는 공고 원문에서 확인해 주세요</p>
    ${support.length?`<h3>지원사업 ${support.length}건</h3><div class="map-notice-results">${support.map(p=>`<article class="local-notice"><button class="text-button" data-detail="${p.id}">${esc(p.title)}</button><p class="small">신청기간 · ${esc(p.period)}</p></article>`).join("")}</div>`:""}
    ${notices.length?`<h3>입법예고 ${notices.length}건</h3><div class="map-notice-results">${notices.map(p=>noticeCard(p)).join("")}</div>`:""}`;
}
function mapView({ rows, groups, area, policy }) {
  const noticeCount = groups.reduce((sum, group) => sum + group.notices.length, 0);
  const choices = rows.map((p) => `<button class="map-choice" data-map-select="${esc(p.id)}" aria-pressed="${policy?.id === p.id}"><strong>${esc(p.title)}</strong><span>${esc(p.region)}</span></button>`).join("");
  const areas = groups.map((g) => `<button class="map-choice" data-map-select="${esc(g.id)}" aria-pressed="${area?.id === g.id}"><strong>${esc(g.label)}</strong><span>공고 ${g.notices.length}건</span></button>`).join("");
  const list = `${areas ? `<h2>지원사업·입법예고 · ${noticeCount}건</h2>${areas}` : ""}${choices ? `<h2>검토한 정책 · ${rows.length}건</h2>${choices}` : ""}`;
  return `<div class="page-top"><h1>어디에 닿는 정책일까요?</h1><div class="button-row"><button class="button" data-action="map-overview">표시 지역 전체 보기</button></div></div><p class="section-intro">보라색 숫자에 묶인 지원사업·입법예고 ${noticeCount}건을 확인할 수 있어요</p>${filters()}<div class="map-layout"><div class="map-list" aria-label="지도에서 볼 지역과 정책">${list || empty("지도에 표시할 자료가 없어요", "다른 검색어나 필터를 선택해 주세요")}</div><section class="map-panel"><div id="policy-map" class="map-canvas" role="region" aria-label="공개 정책과 지자체 입법예고 지도"></div><div class="map-caption" id="map-caption">보라: 지자체 대표 위치 · 숫자는 공고 건수<br>파랑: 행정구역 대표 위치 / 초록: 시설·역 주변 / 주황: 행사 지역 · 사업 경계 표시 제외 <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener">지도 오류 제보</a></div><div class="map-detail">${area ? areaDetail(area) : policy||rows.length ? mapDetail(policy || rows[0]) : groups.length ? areaDetail(groups[0]) : mapDetail(null)}</div></section></div>`;
}
function updateMapSelection(id, html) {
  state.selected = id;
  sync();
  $(".map-detail").innerHTML = html;
  document.querySelectorAll("[data-map-select]").forEach((button) =>
    button.setAttribute("aria-pressed", String(button.dataset.mapSelect === id)));
}
function mountMap({ rows, groups, area, policy }) {
  const container = $("#policy-map");
  if (!container || !window.L) return;
  map = L.map(container, { scrollWheelZoom: false, zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false }).setView([36.3, 127.7], 7);
  const tile = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 18,
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
  }).addTo(map);
  tile.once("tileerror", () => {
    $("#map-caption")?.insertAdjacentHTML("beforeend", " <strong>배경 지도를 불러오지 못하면 위치 목록에서 정책을 확인해 주세요</strong>");
  });
  const bounds = [];
  for (const p of rows) {
    for (const l of p.locations) {
      const point = [l.latitude, l.longitude];
      const selected = p.id === policy?.id;
      const color = l.precision === "event-area" ? "#a96919"
        : ["facility", "station-area"].includes(l.precision) ? "#18714e" : "#075cc9";
      const marker = L.circleMarker(point, {
        radius: selected ? 10 : 7, color, fillColor: color,
        fillOpacity: selected ? 0.9 : 0.55, weight: selected ? 3 : 2,
      }).addTo(map);
      marker.bindPopup(`<strong>${esc(l.label)}</strong><span>${esc(p.title)}</span><p>${prose(l.note)}</p>`);
      marker.on("click", () => updateMapSelection(p.id, mapDetail(p)));
      bounds.push(point);
    }
  }
  for (const group of groups) {
    const point = [group.latitude, group.longitude];
    const label = `${group.label} 공고 ${group.notices.length}건`;
    const selected = group.id === area?.id;
    const marker = L.marker(point, {
      title: label,
      zIndexOffset: selected ? 500 : 0,
      icon: L.divIcon({
        className: selected ? "notice-map-marker is-selected" : "notice-map-marker",
        html: `<span>${group.notices.length}</span>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      }),
    }).addTo(map);
    marker.getElement().setAttribute("aria-label", label);
    marker.bindPopup(`<strong>${esc(label)}</strong><p>공고 목록은 지도 아래에서 확인할 수 있어요</p>`);
    marker.on("click", () => updateMapSelection(group.id, areaDetail(group)));
    bounds.push(point);
  }
  if (neighborhood.current && localOnly) {
    const n = neighborhood.current;
    const box = [[n.bbox[1], n.bbox[0]], [n.bbox[3], n.bbox[2]]];
    L.rectangle(box, { color: "#627086", weight: 1, dashArray: "5,5", fill: false })
      .addTo(map).bindPopup(esc(n.label) + " / 동네 경계의 외접 범위");
    if (!area && !policy) bounds.push(...box);
  }
  if (area) map.setView([area.latitude, area.longitude], area.district ? 10 : 8);
  else if (policy?.locations.length === 1) {
    const l = policy.locations[0];
    map.setView([l.latitude, l.longitude], l.precision === "administrative-area" ? 10 : 13);
  } else if (policy) {
    map.fitBounds(policy.locations.map((l) => [l.latitude, l.longitude]), { padding: [45, 45], maxZoom: 12 });
  } else if (bounds.length) {
    map.fitBounds(bounds, { padding: [24, 24], maxZoom: 10 });
  }
  map.invalidateSize();
}

function compare() {
  const rows = comparisonRows();
  return `<div class="page-top"><div><h1>비교하고, 확인할 점을 남겨요</h1></div>${rows.length ? `<div class="button-row"><button class="button" data-action="csv">${icon("download")}비교 CSV</button><button class="button" data-action="print">인쇄 / PDF</button></div>` : ""}</div><p class="section-intro">최대 4개 정책의 대상·지역·추진 상태·출처를 비교합니다 원문에 없는 효과 점수와 예산은 추정하지 않습니다</p>${
    !rows.length
      ? empty(
          "비교할 정책을 담아 주세요",
          "정책 둘러보기에서 ‘비교에 담기’를 눌러 최대 4개를 선택할 수 있어요",
        )
      : `<div class="comparison-scroll"><table class="comparison"><thead><tr><th scope="col">확인 기준</th>${rows.map((p) => `<th scope="col">${esc(p.title)}<br><button class="text-button small" data-save="${p.id}">비교에서 빼기</button></th>`).join("")}</tr></thead><tbody>${[
          ["분야", (p) => esc(p.category)],
          ["누구를 위한 정책", (p) => esc(p.audience)],
          ["적용 지역", (p) => esc(p.region)],
          ["핵심 내용", (p) => prose(p.summary)],
          ["신청·예고 기간", (p) => esc(p.period||"—")],
          ["발표 당시 상태", (p) => esc(p.status)],
          ["확인할 점", (p) => prose(p.statusNote)],
          [
            "원문 기재 사업비",
            (p) =>
              p.budget
                ? `${esc(p.budget.label)}<br><small>${prose(p.budget.note)}</small>`
                : "원문 검토에서 확인하지 않음",
          ],
          [
            "발표·등록일 / 확인일",
            (p) => `${date(p.publishedAt)} / ${esc(p.reviewedAt)}`,
          ],
          ["출처", (p) => outLink(p.sourceUrl, esc(p.sourceName))],
          [
            "지도",
            (p) =>
              p.mapArea ? `<button class="text-button" data-map="${esc(noticeMapId(p.mapArea))}">적용 지역 보기</button>` : p.locations.length
                ? `<button class="text-button" data-map="${p.id}">적용 지역 보기</button>`
                : p.id.startsWith("local-")?"원문에서 확인":"광역·전국 범위 / 특정 지점 없음",
          ],
        ]
          .map(
            ([name, fn]) =>
              `<tr><th scope="row">${name}</th>${rows.map((p) => `<td>${fn(p)}</td>`).join("")}</tr>`,
          )
          .join("")}</tbody></table></div>`
  }<p class="review-notes policy-promise"><strong>한눈에 비교, 분석</strong></p>`;
}
function sourcesView() {
  return `<h1>데이터와 지도 기준</h1><p class="section-intro">접근·가공 조건과 제공 상태를 확인해 실제 연동 자료와 원문 검토 자료를 구분했어요</p><div id="data-sources" class="sources-grid"><article class="source-card"><h2>기업마당</h2><span class="source-state">지역 지원사업 · 기본 자료 ${state.catalog.regionalPolicies?.length||0}건</span><p>새로 확인을 누르면 기업마당에서 시군구와 시도 지원사업을 다시 조회해요<br>목록의 날짜는 기업마당 등록일이며 신청기간과 대상은 각 공고에서 확인해 주세요</p>${outLink("https://www.bizinfo.go.kr/sii/siia/selectSIIA200View.do","지원사업 공고")}</article><article class="source-card"><h2>국민참여입법센터</h2><span class="source-state">지방 입법예고</span><p>새로 확인을 누르면 공식 목록에서 최대 6건을 다시 조회해요<br>입법예고는 확정되거나 시행된 조례와 달라요</p>${outLink("https://opinion.lawmaking.go.kr/gcom/sgLmPp/list","입법예고 원문")}</article>${state.catalog.sources.map((s) => `<article class="source-card"><h2>${esc(s.name)}</h2><span class="source-state">${esc(s.status)}</span><p>${prose(s.access)}</p><div class="button-row">${outLink(s.docs, "공식 안내")}${outLink(s.url, "자료 보기")}</div></article>`).join("")}</div><section class="method-section"><div class="result-heading"><div><h2>방금 공개된 보도자료</h2><p class="small">행정안전부의 공개 RSS 제목과 원문 링크를 검토한 정책 12건과 별도로 표시해요</p></div><button class="button compact" data-action="refresh-feed">${icon("refresh-cw")}목록 확인</button></div><div id="feed-result">${feedHTML()}</div></section><section id="data-method" class="method-section"><h2>정책을 가공한 기준</h2><ol><li>공식 원문의 공공누리 제1유형을 확인한 12건을 선별했습니다<br>공식 청원이나 주민이 작성한 의견으로 바꾸어 표시하지 않습니다</li><li>핵심 내용·대상·지역·추진 상태를 따로 정리했습니다<br>원문의 사실과 편집자의 판단을 구분하며, 요약은 원문을 대신하는 신청 안내가 아닙니다</li><li>예산·동의 수·심각도·성과 점수는 만들지 않았습니다<br>금액은 원문에서 확인한 경우에만 표시합니다</li><li>사업이 계획인지, 완료 발표인지, 조건부 대책인지 구분했습니다<br>과거 발표의 모집상태를 현재 진행 중으로 간주하지 않습니다</li><li>시민 의견은 실제 접수한 내용만 별도 DB에 저장합니다<br>이전 합성 예시 의견은 공개 목록과 API에서 제외했습니다</li></ol><p class="small">목록 검토일: ${esc(state.catalog.reviewedAt)} / ${prose(state.catalog.scopeNote)}</p><a href="/app/api/policies">가공된 정책 JSON 보기</a></section><section id="map-method" class="method-section"><h2>지도 표시 기준</h2><ul><li>원문이 명시한 지역·역·시설명만 위치 검색에 사용했습니다<br>장소명이 모호하거나 검색 대상이 다르면 정확한 시설 위치로 채택하지 않았습니다</li><li>파랑은 행정구역 대표 위치, 초록은 시설·역 주변, 주황은 행사 지역입니다<br>정확한 사업 경계나 수혜 범위를 뜻하지 않습니다</li><li>전국·광역 정책은 청사 주소 한 점으로 표시하지 않습니다<br>행사장은 정책 전체의 적용 범위와 구분합니다</li><li id="map-source">배경 지도·좌표는 © OpenStreetMap contributors, ODbL입니다<br>장소 좌표는 Nominatim을 제한된 횟수로 조회·캐시했고, 실시간 주소 검색은 제공하지 않습니다</li></ul><div class="button-row">${outLink("https://www.openstreetmap.org/copyright", "지도 저작권")}${outLink("https://operations.osmfoundation.org/policies/nominatim/", "좌표 조회 이용 조건")}</div></section>`;
}
function feedHTML() {
  if (state.feedLoading)
    return '<p role="status">공식 RSS를 확인하고 있어요</p>';
  if (!state.feed)
    return '<p class="small">‘목록 확인’을 누르면 공개 RSS를 조회합니다 개인정보나 시민 의견은 출처 사이트로 전송하지 않습니다</p>';
  if (state.feed.status !== "live")
    return `<p class="notice warning">${prose(state.feed.message)}</p>`;
  return `<p class="small">실제 조회 ${esc(new Date(state.feed.fetchedAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" }))}${state.feed.cached ? " / 30분 캐시" : ""}</p><ul class="feed-list">${state.feed.items.map((p) => `<li>${outLink(p.sourceUrl, esc(p.title))}<time>${date(p.publishedAt)}</time></li>`).join("")}</ul>`;
}
async function loadFeed() {
  if (state.feedLoading) return;
  state.feedLoading = true;
  const box = $("#feed-result");
  if (box) box.innerHTML = feedHTML();
  try {
    state.feed = await requestJSON("/app/api/public-feed");
  } catch {
    state.feed = {
      status: "unavailable",
      message:
        "공식 최신 목록을 가져오지 못했습니다 잠시 후 다시 확인해 주세요",
    };
  }
  state.feedLoading = false;
  if ($("#feed-result")) $("#feed-result").innerHTML = feedHTML();
}
function noticeCard(p, showMap = false) {
  return `<article class="local-notice"><p class="small">${esc(p.mapArea?.label||p.region)} · 공고일 ${date(p.publishedAt)}</p><h3>${outLink(p.sourceUrl, esc(p.title))}</h3>${p.summary?`<p>${prose(p.summary)}</p>`:""}<dl class="detail-facts"><dt>진행 상태</dt><dd>${noticeStatus(p)}</dd>${p.action?`<dt>유형</dt><dd>${esc(p.action)}</dd>`:""}${p.department?`<dt>담당 부서</dt><dd>${esc(p.department)}</dd>`:""}<dt>예고기간</dt><dd>${esc(p.period||"원문에서 확인")}</dd><dt>출처</dt><dd>${outLink(p.sourceUrl,"공고 원문 및 첨부파일")}</dd></dl><div class="button-row"><span class="small">${esc(p.sourceName)} · ${esc(p.reference)}</span>${showMap && p.mapArea ? `<button class="text-button small" data-map="${esc(noticeMapId(p.mapArea))}">지도에서 보기</button>` : ""}<button class="text-button small" data-write="${esc(p.id)}">이 정책에 의견 남기기</button><button class="text-button small" data-save="${esc(p.id)}" aria-pressed="${state.saved.has(p.id)}">${state.saved.has(p.id)?"비교에서 빼기":"비교에 담기"}</button></div></article>`;
}

function directoryControls(){
  const regions=[...new Set([...policies(),...allNotices()].map(rowProvince))].filter(Boolean).sort((a,b)=>a.localeCompare(b,"ko"));
  return `<div class="directory-controls">
    <select id="directory-province" aria-label="목록 지역"><option value="">모든 지역</option>${regions.map(r=>`<option ${r===directoryProvince?"selected":""} value="${esc(r)}">${esc(r)}</option>`).join("")}</select>
    <select id="directory-sort" aria-label="목록 정렬"><option value="newest">최신순</option><option value="oldest" ${directorySort==="oldest"?"selected":""}>오래된순</option></select>
    <button class="chip-btn" type="button" data-action="reset-directory">초기화</button></div>`;
}
function localNoticeList() {
  const q=state.localSearch.trim();
  const directory=nationalDirectory({
    policies:policies(),notices:allNotices(),featured:featured(),latest:currentNotices(),
    query:q,type:searchType,province:directoryProvince,sort:directorySort
  });
  const terms = relatedSearchTerms(q);
  const filtered=q||directoryProvince||searchType!=="all";
  return `${terms.length?`<div class="related-search">함께 찾기 ${terms.map(t=>`<button class="chip-btn" data-search-term="${esc(t)}">${esc(t)}</button>`).join(" ")}</div>`:""}
    <div class="directory-summary" role="status">${filtered?"검색 결과":"상단에 표시된 항목 제외"} <strong>${directory.length.toLocaleString("ko-KR")}건</strong></div>
    ${!directory.length?'<div class="blank">일치하는 항목이 없어요 <button class="chip-btn" data-action="reset-directory">전체 목록 보기</button></div>':""}
    ${directory.length?`<div class="national-list">${directory.slice(0,state.localLimit).map(p=>`
      <div class="national-row ${isNotice(p)?"local-notice":"reviewed-policy"}"><span class="nat-region">${esc(p.mapArea?.label||p.region)}</span>
      <button class="nat-title" data-detail="${esc(p.id)}">${esc(p.title)}</button>
      <span class="nat-date">${esc(p.publishedAt.slice(0,10))}</span><span class="nat-status"><span class="status-pill ${isNotice(p)?"status-open":"cat-urban"}">${typeLabel(p)}</span></span>
      <span class="nat-action"><button class="action-btn" data-detail="${esc(p.id)}" aria-label="${esc(p.title)} 상세">상세</button></span></div>`).join("")}</div>`:""}
    ${directory.length>state.localLimit?`<button class="chip-btn more" data-action="more-local-notices">더 보기 · ${state.localLimit} / ${directory.length}</button>`:""}`;
}
function updateDirectory(type,province,query="",order="newest"){
  searchType=type;
  state.localSearch=query;
  state.localLimit=12;
  directoryProvince=province;
  directorySort=order;
  $("#directory-province").value=province;
  $("#directory-sort").value=order;
  $("#local-notice-search").value=query;
  document.querySelectorAll("[data-tab]").forEach(tab=>{
    tab.classList.toggle("is-active",tab.dataset.tab===type);
    tab.setAttribute("aria-selected",tab.dataset.tab===type);
  });
  drawLocalList();
}
function jumpTo(id){
  const element=document.getElementById(id);
  element?.focus({preventScroll:true});
  element?.scrollIntoView({block:"start"});
}

function drawLocalList() {
  const list = $("#local-notice-list");
  if (list) list.innerHTML = localNoticeList();
}

function latestLabel(){
  const home=neighborhood.current, data=state.latestNotices;
  const scope=home?home.district:"전국 지자체";
  if(!data)return esc(scope)+" · 최신 목록 확인 중";
  const rows=currentNotices();
  const last=rows[0]?.publishedAt;
  const source=data.status==="live"&&data.items.length?"최신 입법예고":data.status==="stale"?"연결 지연 · 저장 자료":"저장 자료";
  const checked=data.fetchedAt?new Intl.DateTimeFormat("ko-KR",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23",timeZone:"Asia/Seoul"}).format(new Date(data.fetchedAt)).replace(/(\d+)\. (\d+)\. /,"$1월 $2일 "):"";
  return esc(scope)+" "+source+" "+rows.length+"건"+(last?" · 최근 공고 "+esc(last):"")+(checked && data.items.length?" · "+checked+" 확인":"");
}
function latestNoticeList() {
  const rows=currentNotices();
  if(!rows.length) return `<p class="blank" role="status">${!state.latestNotices?"입법예고 확인 중":"이 지역에서 확인된 입법예고가 없어요"}</p>`;
  return `<div class="policy-grid">${rows.map(card).join("")}</div>`;
}
async function loadLatestNotices(refreshSource = false) {
  const requestId = ++state.latestRequestId;
  const scope=neighborhood.current;
  state.latestLoading = true;
  const buttons=()=>document.querySelectorAll('[data-action="refresh-local-notices"]');
  for(const b of buttons()){
    b.disabled=true;
    b.classList.add("is-spinning");
    b.querySelector("span").textContent="확인 중…";
  }
  const params=new URLSearchParams();
  if(scope){
    params.set("province",scope.province);
    params.set("district",scope.district);
  }
  if(refreshSource)params.set("refresh","1");
  const suffix=params.size?"?"+params:"";
  const oldNotices=currentNotices().map(p=>p.id);
  const oldIds=featured().map(p=>p.id);
  const active=()=>requestId===state.latestRequestId;
  const updateSupport=async()=>{
    let data;
    try{
      data=await requestJSON("/app/api/regional-policies"+suffix);
    }catch{
      data={fetchedAt:state.catalog.supportRetrievedAt,items:[],...state.support,status:"stale"};
    }
    if(!active())return;
    if(data.status==="stale" && state.support?.items.length && Date.parse(state.support.fetchedAt)>Date.parse(data.fetchedAt))
      data={...state.support,status:"stale"};
    state.support=data;
    mergeSupport(data.items);
    if($("#reviewedGrid")){
      $("#reviewedGrid").innerHTML=supportGrid();
      $("#support-status").innerHTML=supportLabel();
      drawLocalList();
    }
  };
  const updateNotices=async()=>{
    let result;
    try{result=await requestJSON("/app/api/local-notices"+suffix);}
    catch{result={items:[],...state.latestNotices,status:"stale"};}
    if(!active())return;
    const prev=state.latestNotices;
    state.latestNotices=result.status==="stale" && prev?.items.length && Date.parse(prev.fetchedAt)>Date.parse(result.fetchedAt)
      ? {...prev,status:"stale"} : result;
    if($("#latest-notice-list")){
      $("#latest-notice-list").innerHTML=latestNoticeList();
      $("#latest-label").innerHTML=latestLabel();
      drawLocalList();
    }
  };
  await Promise.allSettled([updateSupport(),updateNotices()]);
  if(!active())return;
  state.latestLoading=false;
  for(const b of buttons()){
    b.disabled=false;
    b.classList.remove("is-spinning");
    b.querySelector("span").textContent="새로 확인";
  }
  if(refreshSource&&state.view==="discover"){
    const changed=featured().filter(p=>!oldIds.includes(p.id)).length;
    const noticesChanged=currentNotices().filter(p=>!oldNotices.includes(p.id)).length;
    toast(state.support?.status!=="live"||state.latestNotices?.status!=="live"?
      "일부 원문 연결이 지연돼 저장 자료를 함께 표시해요":
      changed||noticesChanged?[changed&&"정책 "+changed+"건",noticesChanged&&"입법예고 "+noticesChanged+"건"].filter(Boolean).join(" · ")+"이 새로 표시됐어요":"새로 올라온 정책과 입법예고가 없어요");
  }
  if(state.view==="map"&&neighborhood.current&&localOnly&&!state.selected)render();
  if(state.view==="write"&&!$("#policy-choices")?.hidden) updatePolicyOptions($("#feedback-form"));
}

function authorHeaders(create = false) {
  const key = "sepol.feedback.author.v1";
  let token;
  try {
    token = localStorage.getItem(key);
    if (create && !/^[0-9a-f]{64}$/.test(token ?? "")) {
      token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("");
      localStorage.setItem(key, token);
    }
  } catch {
    if (create) throw Error("이 브라우저에서 사이트 데이터 저장을 허용해야 의견을 남길 수 있어요");
  }
  return /^[0-9a-f]{64}$/.test(token ?? "") ? { Authorization: "Bearer " + token } : {};
}
function authorHeadersForWrite() {
  return navigator.locks
    ? navigator.locks.request("sepol.feedback.author.v1", () => authorHeaders(true))
    : authorHeaders(true);
}

function feedbackItem(row) {
  const location = row.neighborhood
    ? `<span class="feedback-place">${icon("map-pin")}${esc(row.neighborhood)}</span>`
    : `<small>정책 적용 지역 ${esc(row.region)}</small>`;
  const policy = row.policy_source_url
    ? outLink(row.policy_source_url, esc(row.policy_title))
    : esc(row.policy_title);
  return `<article class="feedback-item">${location}<small>${row.policy_id?.startsWith("biz-")?"기업마당 등록일":"정책 발표·공고일"} ${date(row.policy_published_at)}</small><h2>${esc(row.title)}</h2><p>${esc(row.content)}</p><div class="button-row"><span class="small">관련 정책 · ${policy}</span>${row.can_delete
    ? `<button class="text-button small delete-feedback" data-action="delete-feedback" data-id="${esc(row.id)}">내 의견 삭제</button>`
    : ""}</div>${threadView(row)}</article>`;
}

function opinions() {
  const intro = `<div class="page-top"><h1>정책을 읽고, 의견을 나눠요</h1><button class="button primary write-button" data-view="write">의견 남기기</button></div><p class="section-intro">이곳에 남긴 의견은 세폴의 시민 의견 목록에 공개돼요<br>행정기관 접수는 별도로 해야 해요</p>`;
  if (state.feedbackError)
    return intro + `<p class="notice warning">${prose(state.feedbackError)} <button class="text-button" data-action="retry-feedback">다시 불러오기</button></p>`;
  if (!state.feedback) return intro + '<p role="status">실제 접수 의견을 불러오고 있어요</p>';
  const { items, total, limit } = state.feedback;
  return intro + (items.length
    ? `<p class="small">총 ${total}건${total > limit ? ` 중 최근 ${limit}건` : ""}</p><div class="feedback-list">${items.map(feedbackItem).join("")}</div>`
    : empty("아직 접수된 시민 의견이 없어요", "첫 번째 의견을 남겨 주세요"));
}

let feedbackLoad = 0;
async function loadFeedback() {
  const request = ++feedbackLoad;
  state.feedbackError = "";
  try {
    const response = await requestJSON("/app/api/feedback", { headers: authorHeaders() });
    if (request !== feedbackLoad) return;
    state.feedback = response;
  } catch (error) {
    if (request !== feedbackLoad) return;
    state.feedbackError = error.message;
  }
  if (state.view === "opinions") render();
}

async function deleteFeedback(button) {
  if (button.disabled || !window.confirm("내 의견과 연결된 댓글 및 투표를 삭제할까요? 삭제 후에는 되돌릴 수 없어요")) return;
  button.disabled = true;
  try {
    await requestJSON("/app/api/feedback/" + encodeURIComponent(button.dataset.id), {
      method: "DELETE",
      headers: authorHeaders(),
    });
    if (state.view === "opinions") await loadFeedback();
    toast("의견을 삭제했어요");
  } catch (error) {
    toast(error.message);
    button.disabled = false;
  }
}

function opinionPolicies() {
  const list = [...featured(), ...currentNotices(), ...policies(),...allNotices()];
  if (state.extraPolicy) list.unshift(state.extraPolicy);
  return [...new Map(list.map((p) => [p.id, p])).values()];
}
function pollView(poll) {
  if(!poll) return "";
  const total=poll.counts.reduce((sum,v)=>sum+v,0);
  return `<section class="poll-box"><strong>${esc(poll.question)}</strong>
    ${poll.options.map((label,i)=>{
      const percent=total?Math.round(100*poll.counts[i]/total):0;
      return `<button type="button" class="poll-option" data-choice="${i}" ${poll.choice==null?"":"disabled"}>
        <span>${poll.choice===i?"✓ ":""}${esc(label)}</span>
        ${poll.choice==null?"":`<small>${poll.counts[i]}표 · ${percent}%</small><progress value="${percent}" max="100"></progress>`}</button>`;
    }).join("")}
    <small>${total}명 참여 · ${poll.choice==null?"한 항목을 누르면 투표가 완료돼요 · 브라우저당 1회":"투표 완료"}</small></section>`;
}
function threadView(row) {
  return `<div class="thread" data-post="${esc(row.id)}">
    <div class="poll-result">${pollView(row.poll)}</div>
    <button type="button" class="chip-btn" data-comments aria-expanded="false">댓글 ${row.commentCount||0}개</button>
    <div class="comment-panel" hidden>
      <form class="comment-form">
        <textarea maxlength="500" required rows="2" aria-label="댓글" placeholder="의견을 나눠 주세요"></textarea>
        <div class="button-row"><label><input type="checkbox" required> 댓글 공개 및 저장에 동의해요</label>
        <button class="button primary" type="submit" disabled>댓글 등록</button></div>
      </form>
      <div class="comment-list"></div>
      <button class="chip-btn" data-older hidden>이전 댓글 더 보기</button>
    </div><small role="status"></small>
  </div>`;
}
async function threadAPI(box,path,method="GET",data){
  const headers=method==="GET"?authorHeaders():await authorHeadersForWrite();
  return requestJSON("/app/api/feedback/"+box.dataset.post+"/"+path,{
    method,headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify(data)
  });
}
async function comments(box,older=false){
  const list=box.querySelector(".comment-list");
  const more=box.querySelector("[data-older]");
  const result=await threadAPI(box,"comments"+(older?"?before="+more.dataset.before:""));
  if(!older) list.replaceChildren();
  for(const c of result.items){
    list.insertAdjacentHTML("beforeend",`<div class="comment"><small>${c.mine?"내 댓글 · ":""}${date(c.created)}</small>
      <p>${esc(c.body)}</p>${c.mine?`<button class="text-button small" data-remove="${c.seq}">내 댓글 삭제</button>`:""}</div>`);
    more.dataset.before=c.seq;
  }
  more.hidden=!result.more;
}
function countComments(box,amount){
  const entry=state.feedback.items.find(row=>row.id===box.dataset.post);
  if(entry) box.querySelector("[data-comments]").textContent="댓글 "+(entry.commentCount+=amount)+"개";
}
async function runThread(button,task){
  const box=button.closest(".thread"), status=box.querySelector("[role=status]");
  if(box.dataset.busy) return;
  box.dataset.busy="1";
  status.textContent="처리 중…";
  try{await task(box);status.textContent="";}
  catch(error){status.textContent=error.message;}
  finally{delete box.dataset.busy;}
}
document.addEventListener("click",e=>{
  const button=e.target.closest(".thread button[type=button],.thread [data-remove],.thread [data-older]");
  if(!button) return;
  runThread(button,async box=>{
    if(button.hasAttribute("data-choice")){
      const {poll}=await threadAPI(box,"votes","POST",{choice:Number(button.dataset.choice)});
      box.querySelector(".poll-result").innerHTML=pollView(poll);
      const row=state.feedback?.items.find(r=>r.id===box.dataset.post);
      if(row) row.poll=poll;
    }else if(button.hasAttribute("data-remove")){
      if(!confirm("내 댓글을 삭제할까요?")) return;
      await threadAPI(box,"comments?id="+button.dataset.remove,"DELETE");
      countComments(box,-1);
      button.closest(".comment").remove();
    }else if(button.hasAttribute("data-older")) await comments(box,true);
    else{
      const panel=box.querySelector(".comment-panel");
      panel.hidden=!panel.hidden;
      button.setAttribute("aria-expanded",!panel.hidden);
      if(!panel.hidden) await comments(box);
    }
  });
});
document.addEventListener("submit",e=>{
  const form=e.target;
  if(!form.matches(".comment-form")) return;
  e.preventDefault();
  const consent=form.querySelector("input").checked;
  if(!consent) return;
  runThread(form,async box=>{
    await threadAPI(box,"comments","POST",{body:form.querySelector("textarea").value,consent});
    form.reset();
    form.querySelector("button").disabled=true;
    countComments(box,1);
    await comments(box);
  });
});
function policyLabel(p){return p.region+" · "+p.title;}
function choosePolicy(form,id){
  const policy=opinionPolicies().find(p=>p.id===id);
  if(!policy) return;
  form.elements.policyId.value=id;
  form.elements.policySearch.value=policyLabel(policy);
  form.elements.policySearch.setCustomValidity("");
  updatePolicyDate(form);
  closeChoices();
}
function closeChoices(){
  const input=$("#feedback-policy");
  if(!input) return;
  $("#policy-choices").hidden=true;
  input.setAttribute("aria-expanded","false");
  input.removeAttribute("aria-activedescendant");
}
function updatePolicyOptions(form,initial){
  if(!form) return;
  if(initial && !form.elements.policySearch.value) return choosePolicy(form,initial);
  const input=form.elements.policySearch,list=$("#policy-choices");
  if(document.activeElement!==input) return;
  const q=form.elements.policyId.value?"":input.value.trim().toLowerCase().replace(/\s/g,"");
  const rows=opinionPolicies().filter(p=>policyLabel(p).toLowerCase().replace(/\s/g,"").includes(q));
  list.innerHTML=rows.map((p,i)=>`<button type="button" role="option" tabindex="-1" id="pick-${i}" data-pick="${esc(p.id)}" aria-selected="${p.id===form.elements.policyId.value}">${esc(policyLabel(p))}</button>`).join("")||"<p>검색 결과가 없어요</p>";
  list.hidden=false;
  list.scrollTop=0;
  input.setAttribute("aria-expanded","true");
  input.removeAttribute("aria-activedescendant");
}
document.addEventListener("focusin",e=>{
  if(e.target.id==="feedback-policy"){
    e.target.select();
    updatePolicyOptions(e.target.form);
  }else if(!e.target.closest(".picker")) closeChoices();
});
document.addEventListener("pointerdown",e=>{
  if(!e.target.closest(".picker")) closeChoices();
});
document.addEventListener("click",e=>{
  const pick=e.target.closest("[data-pick]");
  if(pick) choosePolicy(pick.form,pick.dataset.pick);
  if(e.target.id==="feedback-policy"){
    if(e.target.form.elements.policyId.value) e.target.select();
    updatePolicyOptions(e.target.form);
  }
});
document.addEventListener("keydown",e=>{
  const input=e.target;
  if(input.id!=="feedback-policy"||e.isComposing) return;
  if(e.key==="Escape") return closeChoices();
  if(!["ArrowDown","ArrowUp","Enter"].includes(e.key)) return;
  const list=$("#policy-choices");
  if(list.hidden && e.key==="Enter") return;
  e.preventDefault();
  if(list.hidden) updatePolicyOptions(input.form);
  const options=[...list.querySelectorAll("button")];
  if(!options.length) return;
  const index=options.findIndex(b=>b.id===input.getAttribute("aria-activedescendant"));
  if(e.key==="Enter") return choosePolicy(input.form,options[Math.max(index,0)].dataset.pick);
  const option=options[Math.max(0,Math.min(options.length-1,index+(e.key==="ArrowDown"?1:-1)))];
  options.forEach(b=>b.setAttribute("aria-selected",b===option));
  input.setAttribute("aria-activedescendant",option.id);
  option.scrollIntoView({block:"nearest"});
});
function pollInput(){
  return '<div class="poll-line"><input name="option" aria-label="투표 선택지" maxlength="50" required placeholder="선택지 입력"><button type="button" class="chip-btn" data-poll-remove>삭제</button></div>';
}
document.addEventListener("click",e=>{
  const b=e.target.closest("[data-poll-toggle],[data-poll-add],[data-poll-remove]");
  if(!b) return;
  const box=$("#poll-editor"),list=$("#poll-options");
  if(b.hasAttribute("data-poll-toggle")){
    box.hidden=box.disabled=!box.disabled;
    b.setAttribute("aria-expanded",!box.disabled);
    b.textContent=box.disabled?"+ 투표 만들기":"투표 빼기";
  }else if(b.hasAttribute("data-poll-add")&&list.children.length<6){
    list.insertAdjacentHTML("beforeend",pollInput());
    list.lastElementChild.querySelector("input").focus();
  }else if(b.hasAttribute("data-poll-remove")&&list.children.length>2) b.parentElement.remove();
  list.querySelectorAll("button").forEach(btn=>btn.hidden=list.children.length<=2);
  box.querySelector("[data-poll-add]").hidden=list.children.length>=6;
});

function updatePolicyDate(form) {
  const selected = opinionPolicies().find((p) => p.id === form.elements.policyId.value);
  form.querySelector("#feedback-policy-date").textContent = selected
    ? (selected.kind==="support"?"기업마당 등록일 ":"정책 발표·공고일 ") + date(selected.publishedAt)
    : "선택한 정책의 발표·공고일을 함께 표시해요";
}

function write() {
  if (state.receipt) {
    return `<section class="receipt">${state.receipt.neighborhood ? `<span class="feedback-place">${icon("map-pin")}${esc(state.receipt.neighborhood)}</span>` : ""}<h1>의견을 저장했어요</h1><p>${esc(state.receipt.policyTitle)}</p><p class="small">${state.receipt.support?"기업마당 등록일":"정책 발표·공고일"} ${date(state.receipt.publishedAt)}</p><code>접수 번호: ${esc(state.receipt.id)}</code><div class="button-row"><button class="button primary" data-view="opinions">접수 의견 보기</button><button class="button" data-action="write-again">다른 의견 남기기</button></div></section>`;
  }
  const selected = opinionPolicies().find((p) => p.id === state.selected);
  return `<h1>시민 의견 남기기</h1><p class="section-intro">관련 정책과 공개할 지역을 골라 주세요</p>
    <div class="feedback-layout"><form class="feedback-form" id="feedback-form">
      <div class="feedback-location"><div class="feedback-location-heading">${icon("map-pin")}<strong>의견을 남기는 지역</strong></div>
        <p>선택한 읍·면·동 이름이 의견 위에 공개돼요</p>
        <button class="button compact" type="button" data-action="choose-feedback-location">지역 직접 선택</button>
        <p id="feedback-location-status" class="location-status" role="status" aria-live="polite"></p>
      </div>
      <fieldset class="feedback-fields" aria-label="의견 내용">
        <div class="picker"><label for="feedback-policy">관련 정책</label>
          <input id="feedback-policy" name="policySearch" role="combobox" aria-controls="policy-choices" aria-expanded="false" aria-autocomplete="list" autocomplete="off" required placeholder="지역이나 정책명으로 검색하고 선택하세요" value="${selected?esc(policyLabel(selected)):""}">
          <input type="hidden" name="policyId" value="${selected?esc(selected.id):""}">
          <div id="policy-choices" role="listbox" aria-label="관련 정책 목록" hidden></div>
          <small id="feedback-policy-date">${selected ? "정책 발표·공고일 " + date(selected.publishedAt) : "선택한 정책의 발표·공고일을 함께 표시해요"}</small></div>
        <label for="feedback-title">의견 제목<input id="feedback-title" name="title" minlength="5" maxlength="80" placeholder="5~80자로 구체적으로 적어 주세요" required autocomplete="off"></label>
        <label for="feedback-content">자세한 의견<textarea id="feedback-content" name="content" minlength="15" maxlength="1500" placeholder="누구에게 어떤 영향이 있는지, 어떤 내용을 더 확인하면 좋을지 알려 주세요" required></textarea><small>15~1,500자 · 이름이나 연락처, 상세 주소 등은 적지 마세요</small></label>
        <button type="button" class="chip-btn" data-poll-toggle aria-expanded="false" aria-controls="poll-editor">+ 투표 만들기</button>
        <fieldset id="poll-editor" class="poll-box" disabled hidden>
          <label>투표 질문<input name="question" maxlength="100" required placeholder="어떤 의견을 묻고 싶으세요?"></label>
          <small>선택지 2~6개 · 한 항목만 선택 가능</small>
          <div id="poll-options">${pollInput()+pollInput()}</div>
          <button type="button" class="chip-btn" data-poll-add>+ 선택지 추가</button>
        </fieldset>
        <label class="consent"><input type="checkbox" name="consent" required><span>지역 이름과 의견, 첨부한 투표를 이 서비스에 공개하고 저장하는 데 동의해요</span></label>
        <p id="form-status" class="form-status" role="status" aria-live="polite"></p><button class="button primary write-button" type="submit" disabled>${icon("send")}의견 저장하기</button>
      </fieldset>
    </form><aside class="writing-note"><h2>공개와 삭제</h2><p>내 의견은 작성한 브라우저에서 삭제할 수 있어요</p><p>브라우저의 사이트 데이터를 지우면 삭제 권한도 사라져요</p><p>공식 의견 제출은 관련 정책의 원문에서 확인해 주세요</p></aside></div>`;
}

function chooseFeedbackLocation(form) {
  neighborhood.open((region) => {
    if (!form.isConnected) return;
    form.dataset.neighborhoodCode = region.code;
    const status = form.querySelector("#feedback-location-status");
    status.textContent = region.label;
    status.classList.add("feedback-place");
    form.querySelector('[data-action="choose-feedback-location"]').textContent = "지역 변경";
    form.querySelector("#form-status").textContent = "";
  });
}

function startWriting(id) {
  state.selected = id;
  state.receipt = null;
  state.requestId = crypto.randomUUID();
  go("write");
}

async function loadSelectedNotice() {
  const id = state.selected;
  const form = $("#feedback-form");
  if (!form || !/^local-\d+$/.test(id ?? "") || opinionPolicies().some((p) => p.id === id)) return;
  try {
    const notice = await requestJSON("/app/api/local-notices/" + encodeURIComponent(id));
    if (!form.isConnected) return;
    state.extraPolicy = notice;
    updatePolicyOptions(form, id);
  } catch {
    if (form.isConnected) form.querySelector("#form-status").textContent = "연결된 공고를 확인하지 못했어요 정책 목록에서 다시 골라 주세요";
  }
}

function activateView() {
  if (!state.catalog) return;
  if (state.view === "opinions") loadFeedback();
  if (state.view === "discover" || state.view === "write" || (state.view==="map"&&neighborhood.current)) {
    if (!state.latestNotices&&!state.latestLoading) loadLatestNotices();
    if (state.view === "write") loadSelectedNotice();
  }
}

function details(id) {
  if(id.startsWith("local-")){
    const notice=allNotices().find(p=>p.id===id);
    if(!notice) return;
    $("#dialog-title").textContent="지자체 입법예고";
    $("#dialog-content").innerHTML=noticeCard(notice,true);
    if(!$("#policy-dialog").open) $("#policy-dialog").showModal();
    return;
  }
  const p = policies().find((p) => p.id === id);
  if (!p) return;
  $("#dialog-title").textContent = p.title;
  if(p.kind==="support"){
    $("#dialog-content").innerHTML=`<article class="policy-detail">${badge(p)}
      ${p.overview?`<p class="lead">${prose(p.overview)}</p>`:""}<dl class="detail-facts">${p.overview?`<dt>지원 대상</dt><dd>${prose(p.audience)}</dd><dt>지원 내용</dt><dd>${prose(p.summary)}</dd>`:""}${p.method?`<dt>신청 방법</dt><dd>${prose(p.method)}</dd>`:""}<dt>소관 지자체</dt><dd>${esc(p.region)}</dd>
      <dt>사업수행기관</dt><dd>${esc(p.agency)}</dd>
      <dt>기업마당 등록일</dt><dd>${date(p.publishedAt)}</dd>
      <dt>신청기간</dt><dd>${esc(p.period)}</dd>
      <dt>출처</dt><dd>${outLink(p.sourceUrl,"기업마당 공고 원문 열기")}</dd></dl>
      <p>신청 자격, 예산 소진 여부와 변경 사항은 공고 원문에서 확인해 주세요</p>
      <div class="button-row"><button class="button primary" data-write="${p.id}">의견 남기기</button>
      <button class="button" data-save="${p.id}">${state.saved.has(p.id)?"비교에서 빼기":"비교에 담기"}</button>
      ${p.mapArea?`<button class="button" data-map="${esc(noticeMapId(p.mapArea))}">지도에서 보기</button>`:""}</div></article>`;
    if(!$("#policy-dialog").open) $("#policy-dialog").showModal();
    return;
  }
  $("#dialog-content").innerHTML =
    `<article class="policy-detail">${badge(p)}<p class="lead">${prose(p.summary)}</p><dl class="detail-facts"><dt>정책·사업 대상</dt><dd>${esc(p.audience)}</dd><dt>적용 지역</dt><dd>${esc(p.region)}</dd><dt>발표 당시 상태</dt><dd>${esc(p.status)}</dd><dt>발표일</dt><dd>${date(p.publishedAt)}</dd><dt>원문 확인일</dt><dd>${esc(p.reviewedAt)}</dd><dt>원문 제목</dt><dd>${esc(p.sourceTitle)}</dd><dt>출처</dt><dd>${outLink(p.sourceUrl, esc(p.sourceName))}</dd><dt>이용 조건</dt><dd>${outLink(p.licenseUrl, "공공누리 제1유형 / 출처표시")}</dd><dt>원문 확인 사업비</dt><dd>${p.budget ? `${esc(p.budget.label)} — ${prose(p.budget.note)}` : "이번 원문 검토에서 확인하지 않았습니다"}</dd></dl><section class="detail-section"><h3>확인할 점</h3><p>${prose(p.statusNote)}</p></section><section class="detail-section"><h3>왜 이 위치에 표시했나요?</h3><p>${prose(p.locationEvidence)}</p>${p.locations.length ? p.locations.map((l) => `<div class="location-row"><strong>${esc(l.label)}</strong><small>${prose(l.note)}</small><small>좌표 ${l.latitude.toFixed(5)}, ${l.longitude.toFixed(5)} / OSM 지명 조회 결과</small><div class="button-row">${outLink(l.geoSourceUrl, "좌표 출처")}</div></div>`).join("") : "<p>정책의 대상이 전국 또는 광역 범위여서 임의의 지점 핀을 생성하지 않았습니다</p>"}</section><div class="button-row"><button class="button primary" data-write="${p.id}">이 정책에 의견 남기기</button><button class="button" data-save="${p.id}" aria-pressed="${state.saved.has(p.id)}">${state.saved.has(p.id) ? "✓ 비교에 담음" : "비교에 담기"}</button></div><p class="small">직접 작성한 요약이며 공식 발표를 대체하지 않습니다 후속 고시·모집조건·운행 여부는 출처에서 확인해 주세요</p></article>`;
  if (!$("#policy-dialog").open) $("#policy-dialog").showModal();
}
function render() {
  if (map) {
    map.stop(); map.remove();
    map = null;
  }
  const active = document.activeElement;
  const activeId = active?.id,
    selection = active?.type === "search" ? active.selectionStart : null;
  document.querySelectorAll("nav [data-view]").forEach((a) => {
    const current =
      a.dataset.view === state.view;
    a.classList.toggle("is-active",current);
    if (current) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  $("#saved-count").textContent = state.saved.size;
  if (state.error) {
    $("#workspace").innerHTML =
      `<section class="empty-state"><h1>정책 목록에 연결하지 못했어요</h1><p>${prose(state.error)}</p><button class="button primary" data-action="reload">다시 불러오기</button></section>`;
    return;
  }
  if (!state.catalog) return;
  const browse=state.view==="discover";
  $("#workspace").classList.toggle("browse",browse);
  $("#browse-head").hidden=!browse;
  $("#neighborhood-bar").hidden=!browse&&state.view!=="map";
  if (!$("#region-options")) {
    const options=document.createElement("div");
    options.id="region-options";
    $("#neighborhood-bar").append(options);
  }
  $("#region-options").innerHTML="";
  const visibleMap = state.view === "map" ? mapData() : null;
  $("#workspace").innerHTML = {
    discover,
    map: () => mapView(visibleMap),
    compare,
    opinions,
    sources: sourcesView,
    write,
  }[state.view]();
  if (visibleMap) mountMap(visibleMap);
  if (activeId && document.getElementById(activeId)) {
    document.getElementById(activeId).focus({ preventScroll: true });
    if (selection !== null)
      document.getElementById(activeId).setSelectionRange(selection, selection);
  }
}
function go(view) {
  if (!views.includes(view)) return;
  $("#policy-dialog").close();
  state.view = view;
  sync(true);
  render();
  window.scrollTo({ top: 0, behavior: "instant" });
  $("#workspace").focus({ preventScroll: true });
  activateView();
}
async function requestJSON(url, options = {}) {
  const r = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(15000),
  });
  let j;
  try {
    j = await r.json();
  } catch {
    throw Error("응답을 읽지 못했습니다 잠시 후 다시 시도해 주세요");
  }
  if (!r.ok) throw Error(j.error || "연결을 확인해 주세요");
  return j;
}
async function load() {
  state.error = "";
  try {
    state.catalog = await requestJSON("/app/api/policies");
    if (state.catalog.mode !== "reviewed-publications")
      throw Error("정책 자료 형식이 올바르지 않습니다");
    mergeSupport(state.catalog.regionalPolicies||[]);
    const known = new Set([...policies(), ...allNotices()].map(p=>p.id));
    await Promise.all([...new Set([...state.saved].slice(0,4).concat(state.selected))].filter(id=>/^(local-\d+|biz-PBLN_\d{15})$/.test(id)&&!known.has(id)).map(async id=>{
      try {
        const result=await requestJSON("/app/api/"+(id.startsWith("biz-")?"regional-policies/":"local-notices/")+id);
        const item=result;
        if(item.id===id){ if(item.kind==="support")mergeSupport([item]);else savedNotices.set(id,item); known.add(id); }
      } catch {}
    }));
    state.saved = new Set([...state.saved].filter((id) => known.has(id)));
  } catch (e) {
    state.error = e.message;
  }
  render();
  activateView();
}
function csv() {
  const rows = comparisonRows();
  const quote = (v) => {
    let s = String(v ?? "");
    if (/^[=+@-]/.test(s)) s = "'" + s;
    return `"${s.replaceAll('"', '""')}"`;
  };
  const data = [
    [
      "정책",
      "요약",
      "지역",
      "대상",
      "발표 당시 상태",
      "확인할 점",
      "발표·등록일",
      "검토일",
      "출처",
      "원문 URL",
    ],
    ...rows.map((p) => [
      p.title,
      p.summary,
      p.region,
      p.audience,
      p.status,
      p.statusNote,
      p.publishedAt,
      p.reviewedAt,
      p.sourceName,
      p.sourceUrl,
    ]),
  ]
    .map((row) => row.map(quote).join(","))
    .join("\r\n");
  const url = URL.createObjectURL(
    new Blob(["\uFEFF" + data], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "공개정책-비교.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
document.addEventListener("click", (e) => {
  const b = e.target.closest(
    "[data-view],[data-detail],[data-save],[data-map],[data-map-select],[data-write],[data-action],[data-search-term]",
  );
  if (!b) return;
  e.preventDefault();
  if (b.dataset.searchTerm) {
    if(state.view==="discover"){
      $("#local-notice-search").value=state.localSearch=b.dataset.searchTerm;
      state.localLimit=12;
      return drawLocalList();
    }
    state.search = b.dataset.searchTerm;
    sync();
    return render();
  }
  if (b.dataset.view === "write") return startWriting(null);
  if (b.dataset.view) {
    go(b.dataset.view);
    if (b.dataset.section) document.getElementById(b.dataset.section)?.scrollIntoView();
    return;
  }
  if (b.dataset.detail) return details(b.dataset.detail);
  if (b.dataset.save) {
    const open = $("#policy-dialog").open,
      id = b.dataset.save;
    save(id);
    if (open) details(id);
    return;
  }
  if (b.dataset.map) {
    $("#policy-dialog").close();
    if (state.view!=="map" || b.dataset.map.startsWith("area:")) {
      localOnly = false;
      state.search = "";
      state.category = "all";
      state.region = "all";
    }
    state.selected = b.dataset.map;
    return go("map");
  }
  if (b.dataset.mapSelect) {
    state.selected = b.dataset.mapSelect;
    sync();
    return render();
  }
  if (b.dataset.write) return startWriting(b.dataset.write);
  const action = b.dataset.action;
  if(action==="jump") return jumpTo(b.dataset.target);
  if(action==="region-list"){
    updateDirectory("policy",neighborhood.current?.province||"");
    return jumpTo("search-heading");
  }
  if(action==="reset-directory"){
    updateDirectory("all","");
    return $("#local-notice-search").focus({preventScroll:true});
  }

  if(action==="theme"){
    document.documentElement.classList.toggle("contrast");
    b.setAttribute("aria-pressed",document.documentElement.classList.contains("contrast"));
    return;
  }
  if(action==="tab"){
    searchType=b.dataset.tab;
    state.localLimit=12;
    document.querySelectorAll("[data-tab]").forEach(tab=>{
      tab.classList.toggle("is-active",tab===b);
      tab.setAttribute("aria-selected",tab===b);
    });
    return drawLocalList();
  }
  if (action === "choose-feedback-location") return chooseFeedbackLocation(b.form);
  if (action === "delete-feedback") return deleteFeedback(b);
  if (action === "refresh-local-notices") return loadLatestNotices(true);
  if (action === "map-overview") {
    localOnly=false;
    state.search="";
    state.category="all";
    state.region="all";
    state.selected = null;
    sync();
    return render();
  }
  if (action === "more-local-notices") {
    const previous=state.localLimit;
    state.localLimit+=24;
    drawLocalList();
    document.querySelectorAll(".national-list .nat-title")[previous]?.focus({preventScroll:true});
    return;
  }
  if (action === "close-dialog") $("#policy-dialog").close();
  if (action === "reload") load();
  if (action === "toggle-local") {
    localOnly = !localOnly;
    state.selected = null;
    sync();
    render();
  }
  if (action === "refresh-feed") loadFeed();
  if (action === "retry-feedback") loadFeedback();
  if (action === "csv") csv();
  if (action === "print") window.print();
  if (action === "write-again") {
    startWriting(null);
  }
});
let searchTimer;
document.addEventListener("input", (e) => {
  if (e.target.id === "local-notice-search") {
    state.localSearch = e.target.value;
    state.localLimit = 12;
    drawLocalList();
  }
  if (e.target.id === "feedback-policy") {
    e.target.form.elements.policyId.value="";
    e.target.setCustomValidity("목록에서 관련 정책을 선택해 주세요");
    updatePolicyDate(e.target.form);
    updatePolicyOptions(e.target.form);
  }
  if (e.target.id === "policy-search") {
    state.search = e.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      sync();
      render();
    }, 180);
  }
});
document.addEventListener("change", (e) => {
  if(e.target.id==="directory-province"||e.target.id==="directory-sort"){
    updateDirectory(searchType,$("#directory-province").value,state.localSearch,$("#directory-sort").value);
    return;
  }
  if (e.target.id === "category-filter") {
    state.category = e.target.value;
    sync();
    render();
  }
  if (e.target.id === "region-filter") {
    state.region = e.target.value;
    sync();
    render();
  }
  if(e.target.matches("#feedback-form [name=consent], .comment-form input[type=checkbox]")){
    const form=e.target.form;
    form.querySelector("[type=submit]").disabled=!e.target.checked||!!form.dataset.saving;
  }
});
document.addEventListener("submit", async (e) => {
  if(e.target.id==="searchForm"){e.preventDefault();drawLocalList();$("#local-notice-list").scrollIntoView();return;}
  if (e.target.id !== "feedback-form") return;
  e.preventDefault();
  const form = e.target,
    data = new FormData(form),
    button = form.querySelector("[type=submit]"),
    status = $("#form-status");
  if(button.disabled||!form.elements.consent.checked||form.dataset.saving) return;
  if(!data.get("policyId")) {status.textContent="목록에서 관련 정책을 선택해 주세요";return;}
  if (!form.dataset.neighborhoodCode) {
    status.textContent = "의견을 남길 지역을 골라 주세요";
    form.querySelector('[data-action="choose-feedback-location"]').focus();
    return;
  }
  button.disabled = true;
  form.dataset.saving="1";
  status.textContent = "저장 중…";
  try {
    const result = await requestJSON("/app/api/feedback", {
      method: "POST",
      headers: { ...await authorHeadersForWrite(), "Content-Type": "application/json" },
      body: JSON.stringify({
        policyId: data.get("policyId"),
        ...(data.has("question")?{poll:{question:data.get("question"),options:data.getAll("option")}}:{}),
        title: data.get("title"),
        content: data.get("content"),
        consent: data.get("consent") === "on",
        neighborhoodCode: form.dataset.neighborhoodCode,
        requestId: state.requestId,
      }),
    });
    state.receipt = {...result,support:data.get("policyId").startsWith("biz-")};
    state.requestId = crypto.randomUUID();
    state.feedback = null;
    if (state.view === "write") render();
  } catch (e) {
    status.textContent = e.message;
    delete form.dataset.saving;
    button.disabled = !form.elements.consent.checked;
  }
});
window.addEventListener("popstate", () => {
  const p = new URLSearchParams(location.search);
  state.view = views.includes(p.get("view")) ? p.get("view") : "discover";
  state.search = p.get("search") || "";
  state.category = p.get("category") || "all";
  state.region = p.get("region") || "all";
  state.selected = p.get("policy");
  render();
  activateView();
});
load().then(() => neighborhood.start());
setInterval(() => {
  if (!document.hidden && state.view === "discover" && !state.latestLoading) loadLatestNotices();
}, 120000);
