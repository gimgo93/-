import {
  loadRegionIndex,
  locateNeighborhood,
  readSavedNeighborhood,
  storeNeighborhood,
  STORAGE_KEY,
  AUTO_KEY,
} from "./neighborhood.js?v=5";
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export function setupNeighborhood({ onChange }) {
  let current = readSavedNeighborhood(),
    index = null,
    busy = false,
    manualProvince = "",
    manualDistrict = "",
    onPick = null;
  const bar = document.getElementById("neighborhood-bar"),
    dialog = document.getElementById("neighborhood-dialog");
  function draw() {
    bar.innerHTML = `      <div class="region-controls">
        <button type="button" class="region-label" data-neighborhood="open">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10z"/>
            <circle cx="12" cy="11" r="2.2"/>
          </svg>
          우리 동네 설정
        </button>
      ${current ? `<button class="chip-btn is-selected" data-neighborhood="open">${esc(current.label)}</button><button class="chip-btn" data-neighborhood="clear">설정 해제</button>` : ""}
      <div id="region-options"></div></div>
      <div class="legend-row" aria-label="분류 범례">
      ${[["생활안전","open"],["의료","health"],["교통","culture"],["환경","env"],["복지","welfare"],["산업·일자리","economy"]].map(([label,color])=>`<span class="legend-item"><span class="swatch" style="background:var(--${color==="open"?"status":"cat"}-${color}-bg)"></span>${label}</span>`).join("")}</div>`;
  }
  function open(pick = null) {
    onPick = pick;
    dialog.innerHTML = `<div class="dialog-top"><h2 id="neighborhood-title">${pick ? "의견을 남길 지역 선택" : "우리 동네 설정"}</h2><button class="icon-button" data-neighborhood="close" aria-label="동네 설정 닫기">×</button></div><p class="location-intro">${pick ? "시·도, 시·군·구, 읍·면·동을 선택해 주세요" : "현재 위치로 기본 동네를 설정하거나 아래에서 직접 선택할 수 있어요"}</p><section class="location-option"><h3>현재 위치로 동네 찾기</h3><p>‘위치 권한 요청’을 누르면 브라우저의 위치 허용 창이 열립니다<br>정확한 좌표는 이 기기 안에서 행정동 경계와 대조하며 서버나 외부 주소 변환 업체로 보내지 않습니다<br>저장하는 정보는 동네 이름·대표 위치입니다<br>선택한 시·군·구 이름은 관련 입법예고를 찾을 때 서버에서 공식 목록을 조회하는 데 사용합니다</p><button class="button primary" data-neighborhood="locate" ${busy ? "disabled" : ""}>${busy ? "동네를 찾는 중…" : "위치 권한 요청"}</button><p class="small">브라우저·기기 설정에서 위치 권한을 언제든 취소할 수 있습니다</p></section><div class="location-divider">또는 직접 선택</div><form id="neighborhood-form"><label for="neighborhood-province">시·도<select id="neighborhood-province" required><option value="">목록을 불러오는 중…</option></select></label><label for="neighborhood-district">시·군·구<select id="neighborhood-district" required disabled><option value="">시·도를 먼저 선택하세요</option></select></label><label for="neighborhood-town">읍·면·동<select id="neighborhood-town" required disabled><option value="">시·군·구를 먼저 선택하세요</option></select></label><button class="button" type="submit">${pick ? "이 지역 선택" : "선택한 동네를 기본으로 설정"}</button></form><p id="location-status" class="location-status" role="status" aria-live="polite"></p><p class="small">2026-10-01 행정동 경계를 사용합니다<br>경계 부근·측정 오차로 다르게 나올 수 있으니 확인 후 변경하세요 <a href="/app/licenses/Neighborhood-DATA-LICENSE.txt" target="_blank" rel="noopener">경계 데이터 출처·이용 조건</a></p>`;
    if (!dialog.open) dialog.showModal();
    populate().catch((e) => setStatus(e.message));
  }
  function setStatus(message) {
    const target = document.getElementById("location-status");
    if (target) target.textContent = message;
  }
  async function populate() {
    index = await loadRegionIndex();
    manualProvince = current?.province || "";
    manualDistrict = current?.district || "";
    fillProvince();
  }
  function fillProvince() {
    const select = document.getElementById("neighborhood-province");
    if (!select) return;
    select.innerHTML =
      '<option value="">시·도 선택</option>' +
      [...new Set(index.regions.map((r) => r.province))]
        .map(
          (v) =>
            `<option ${manualProvince === v ? "selected" : ""}>${esc(v)}</option>`,
        )
        .join("");
    fillDistrict();
  }
  function fillDistrict() {
    const select = document.getElementById("neighborhood-district");
    const rows = index.regions.filter((r) => r.province === manualProvince);
    const values = [...new Set(rows.map((r) => r.district))];
    select.disabled = !manualProvince;
    select.innerHTML =
      '<option value="">시·군·구 선택</option>' +
      values
        .map(
          (v) =>
            `<option ${manualDistrict === v ? "selected" : ""}>${esc(v)}</option>`,
        )
        .join("");
    fillTown();
  }
  function fillTown() {
    const select = document.getElementById("neighborhood-town");
    const rows = index.regions.filter(
      (r) => r.province === manualProvince && r.district === manualDistrict,
    );
    select.disabled = !rows.length;
    select.innerHTML =
      '<option value="">읍·면·동 선택</option>' +
      rows
        .map(
          (r) =>
            `<option value="${esc(r.code)}" ${current?.code === r.code ? "selected" : ""}>${esc(r.town)}</option>`,
        )
        .join("");
  }
  function apply(region, method) {
    if (onPick) {
      const pick = onPick;
      onPick = null;
      dialog.close();
      pick(region);
      return;
    }
    current = storeNeighborhood(region, method);
    draw();
    dialog.close();
    onChange(current);
  }
  async function locate({ silent = false } = {}) {
    if (busy) return;
    const pick = onPick;
    const previous=current;
    if (!navigator.geolocation) {
      if (!silent)
        setStatus(
          "이 브라우저는 위치 기능을 지원하지 않습니다 동네를 직접 선택해 주세요",
        );
      return;
    }
    busy = true;
    setStatus("기기의 위치를 확인하고 있습니다");
    const button = dialog.querySelector("[data-neighborhood=locate]");
    if (button) {
      button.disabled = true;
      button.textContent = "동네를 찾는 중…";
    }
    try {
      const { region, accuracy } = await locateNeighborhood();
      if (!region)
        throw Error(
          "현재 위치의 행정동을 확인하지 못했습니다 해외·해상·경계 부근이거나 경계 데이터 밖일 수 있습니다 직접 동네를 선택해 주세요",
        );
      if (accuracy > 1500) {
        if (silent) return;
        setStatus(
          `측정 오차가 약 ${Math.round(accuracy / 1000)}km여서 ${region.label}로 확정하지 않았습니다 아래에서 동네를 직접 확인해 주세요`,
        );
        index = await loadRegionIndex();
        manualProvince = region.province;
        manualDistrict = region.district;
        fillProvince();
        document.getElementById("neighborhood-town").value = region.code;
        return;
      }
      if (!silent && (!dialog.open || onPick !== pick)) return;
      if (silent && (onPick||previous!==current||dialog.open)) return;
      apply(region, "location");
    } catch (e) {
      if (!silent)
        setStatus(
          e.code === 1
            ? "위치 권한이 허용되지 않았습니다 직접 동네를 선택하거나 브라우저 설정에서 위치 권한을 바꿔 주세요"
            : e.code === 2
              ? "현재 위치를 확인할 수 없습니다 기기의 위치 서비스를 확인하거나 직접 선택해 주세요"
              : e.code === 3
                ? "위치 확인 시간이 초과되었습니다 다시 시도하거나 직접 선택해 주세요"
                : e.message || "동네를 찾지 못했습니다 직접 선택해 주세요",
        );
    } finally {
      busy = false;
      const b = dialog.querySelector("[data-neighborhood=locate]");
      if (b) {
        b.disabled = false;
        b.textContent = "위치 권한 요청";
      }
    }
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-neighborhood]");
    if (!b) return;
    e.preventDefault();
    const action = b.dataset.neighborhood;
    if (action === "open") open();
    if (action === "close") dialog.close();
    if (action === "locate") locate();
    if (action === "clear") {
      current = null;
      try {
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(AUTO_KEY);
      } catch {}
      draw();
      onChange(null);
    }
  });
  document.addEventListener("change", (e) => {
    if (!index) return;
    if (e.target.id === "neighborhood-province") {
      manualProvince = e.target.value;
      manualDistrict = "";
      fillDistrict();
    }
    if (e.target.id === "neighborhood-district") {
      manualDistrict = e.target.value;
      fillTown();
    }
  });
  document.addEventListener("submit", (e) => {
    if (e.target.id !== "neighborhood-form") return;
    e.preventDefault();
    const region = index?.regions.find(
      (r) => r.code === document.getElementById("neighborhood-town").value,
    );
    if (region) apply(region, "manual");
    else setStatus("읍·면·동까지 선택해 주세요");
  });
  dialog.addEventListener("close", () => {
    if (!dialog.open) onPick = null;
  });
  draw();
  return {
    get current() {
      return current;
    },
    open,
    async start() {
      let auto = false;
      try {
        auto = localStorage.getItem(AUTO_KEY) === "true";
      } catch {}
      if (auto && navigator.permissions) {
        try {
          const permission = await navigator.permissions.query({
            name: "geolocation",
          });
          if (permission.state === "granted") await locate({ silent: true });
        } catch {}
      }
    },
  };
}
