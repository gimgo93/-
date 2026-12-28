import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const base = process.env.APP_TEST_URL || "http://127.0.0.1:8789";
assert.ok(
  ["127.0.0.1", "localhost"].includes(new URL(base).hostname),
  "UI writes/mocked location tests must be local",
);
const output = path.resolve(process.env.SEPOL_TEST_OUTPUT || "artifacts/sepol");
await fs.mkdir(output, { recursive: true });
const browser = await puppeteer.launch({
  executablePath:
    process.env.CHROME_PATH ||
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  headless: true,
  args: ["--disable-background-networking", "--no-first-run"],
});
const results = [],
  errors = [];
let submittedId;
try {
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(()=>document.addEventListener("DOMContentLoaded",()=>{
    document.documentElement.style.scrollBehavior="auto";
  }));
  await page.setViewport({ width: 1440, height: 1050 });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (
      m.type() === "error" &&
      /Content Security Policy|SyntaxError|ReferenceError/.test(m.text())
    )
      errors.push(m.text());
  });
  await page.goto(`${base}/app/`, { waitUntil: "networkidle0" });
  await page.waitForSelector(".policy-card");

  assert.equal(await page.$$eval("#reviewedGrid .policy-card",a=>a.length),4);
  assert.match(await page.title(), /sepol/);
  await page.screenshot({
    path: path.join(output, "sepol-policies-desktop.png"),
    fullPage: true,
  });
  const verifyDirectory = async () => {
    await page.waitForSelector("#latest-notice-list article");
    await page.waitForSelector(".policy-tools .refresh-btn:enabled");
    const report=await page.evaluate(async()=>{
      const d=await fetch("/app/api/policies").then(r=>r.json());
      const required=[...d.policies,...d.regionalPolicies,...d.localNotices].map(p=>p.id);
      while(document.querySelector("[data-action=more-local-notices]"))
        document.querySelector("[data-action=more-local-notices]").click();
      const ids=[...document.querySelectorAll("#reviewedGrid h3 [data-detail],#latest-notice-list h3 [data-detail],#local-notice-list .nat-title")].map(b=>b.dataset.detail);
      return [ids.length===new Set(ids).size,required.every(id=>ids.includes(id))];
    });
    assert.deepEqual(report,[true,true]);
  };
  await verifyDirectory();
  results.push("상단 정책과 전국 목록 간 중복·누락 없음");
  await page.click("[data-neighborhood=open]");
  await page.waitForFunction(
    () => document.querySelector("#neighborhood-province").options.length > 2,
  );
  await page.select("#neighborhood-province", "경상북도");
  await page.select("#neighborhood-district", "김천시");
  const town = await page.$$eval(
    "#neighborhood-town option",
    (els) => els.find((e) => e.textContent === "율곡동")?.value,
  );
  assert.ok(town);
  await page.select("#neighborhood-town", town);
  await page.click("#neighborhood-form [type=submit]");
  await page.waitForFunction(() =>
    document.querySelector("#neighborhood-bar").textContent.includes("율곡동"),
  );
  assert.match(await page.$eval("#reviewedGrid .policy-card",e=>e.textContent),/김천시/);
  await page.reload({ waitUntil: "networkidle0" });
  assert.match(
    await page.$eval("#neighborhood-bar", (e) => e.textContent),
    /율곡동/,
  );
  assert.match(await page.$eval("#latest-label", (e) => e.textContent), /김천시 최신 입법예고/);
  assert.match(await page.$eval("#latest-notice-list .local-notice", (e) => e.textContent), /경상북도 김천시/);
  assert.equal(await page.$eval("#latest-notice-list", (element) =>
    !!(element.compareDocumentPosition(document.querySelector("#reviewedGrid")) & Node.DOCUMENT_POSITION_PRECEDING),
  ), true);
  await verifyDirectory();
  const refreshed = page.waitForRequest((request) =>
    new URL(request.url()).searchParams.get("refresh") === "1",
  );
  const policyRequest=page.waitForRequest(r=>r.url().includes("/api/regional-policies?")&&r.url().includes("refresh=1"));
  await page.$eval("[data-action=refresh-local-notices]",b=>b.click());
  await policyRequest;
  await refreshed;
  await page.waitForFunction(() =>
    document.querySelector("[data-action=refresh-local-notices]")?.disabled === false,
  );
  results.push("동네 맞춤 최신 공고와 ‘새로 확인’ 원본 재조회");
  results.push("시·도/시군구/동 직접 선택·맞춤 정책·새로고침 저장");
  await page.click("[data-action=region-list]");
  assert.equal(await page.$eval("#directory-province",e=>e.value),"경상북도");
  assert.equal(await page.$("#local-notice-list .local-notice"),null);
  await page.click("[data-action=reset-directory]");
  assert.equal(await page.$$("#reviewedGrid .policy-card").then((a) => a.length), 4);
  await page.click("[data-neighborhood=clear]");
  await page.waitForSelector("#latest-notice-list .local-notice");
  await page.click("#reviewedGrid .policy-card [data-save]");
  await page.click("#reviewedGrid .policy-card:nth-child(2) [data-save]");
  await page.click("nav [data-view=compare]");
  await page.waitForSelector(".comparison");
  assert.equal(await page.$$eval(".comparison thead th", (a) => a.length), 3);
  results.push("정책 비교와 실제 출처 표시");
  await page.click("nav [data-view=map]");
  await page.waitForSelector(".leaflet-container");
  await page.waitForFunction(
    () => document.querySelectorAll(".leaflet-tile-loaded").length > 0,
    { timeout: 15000 },
  );
  await page.waitForSelector(".notice-map-marker");
  assert.ok(await page.$(".map-detail [data-detail]"));
  await page.screenshot({
    path: path.join(output, "sepol-map-desktop.png"),
    fullPage: true,
  });
  results.push("실제 지도 타일·정책 선택·지자체 입법예고 핀");
  assert.equal(await page.$("nav [data-view=sources]"), null);
  assert.equal(await page.$(".map-list-note"), null);
  await page.click(".site-footer [data-view=sources]");
  assert.equal(
    await page.$eval("#workspace h1", (e) => e.textContent),
    "데이터와 지도 기준",
  );
  await page.click("[data-action=refresh-feed]");
  await page.waitForFunction(
    () =>
      document.querySelector("#feed-result")?.textContent &&
      !document
        .querySelector("#feed-result")
        .textContent.includes("확인하고 있어요"),
    { timeout: 20000 },
  );
  const feedText = await page.$eval("#feed-result", (e) => e.textContent);
  results.push(
    `공개 RSS 상태: ${feedText.includes("실제 조회") ? "실제 목록 수신" : "연결 오류를 명시적으로 표시"}`,
  );
  await page.click("nav [data-view=discover]");
  await page.waitForSelector("#latest-notice-list .local-notice");
  assert.equal(await page.$$("main input[type=search]").then((fields) => fields.length), 1);
  await page.click('[data-tab="policy"]');
  assert.equal(await page.$$("#local-notice-list .reviewed-policy").then(a=>a.length),12);
  await page.click('[data-tab="notice"]');
  assert.equal(await page.$("#local-notice-list .reviewed-policy"),null);
  await page.click('[data-tab="all"]');
  await page.type("#local-notice-search", "돌봄");
  await page.waitForSelector('.related-search [data-search-term="복지"]');
  await page.click('.related-search [data-search-term="복지"]');
  assert.equal(await page.$eval("#local-notice-search", (input) => input.value), "복지");
  await page.$eval("#local-notice-search", (input) => {
    input.value = "";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.waitForFunction(() => !document.querySelector(".related-search"));
  results.push("관리형 연관 검색어 추천과 선택 검색");
  assert.equal(await page.$(".hero-facts"), null);
  assert.equal(await page.$eval(".site-footer span", (e) => e.textContent), "정책 제안 & 정책 비교");
  await page.type("#local-notice-search", "가평");
  assert.match(await page.$eval("#local-notice-list", (e) => e.textContent), /가평/);
  assert.equal(await page.$$("#latest-notice-list .local-notice").then((a) => a.length), 6);
  for (const city of ["거제", "상주", "김천"]) {
    await page.$eval("#local-notice-search", (input, value) => {
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, city);
    assert.match(await page.$eval("#local-notice-list .local-notice", (e) => e.textContent), new RegExp(city));
  }
  results.push("거제·상주·김천 공고 검색과 최신 공고 6건");
  // One synthetic local opinion, removed by exact UUID after the test.
  await page.click(".site-header [data-view=write]");
  await page.$eval("[data-action=choose-feedback-location]",b=>b.click());
  await page.waitForFunction(() => document.querySelector("#neighborhood-province").options.length > 2);
  await page.select("#neighborhood-province", "경상북도");
  await page.select("#neighborhood-district", "김천시");
  await page.select("#neighborhood-town", "4715059500");
  await page.click("#neighborhood-form [type=submit]");
  const place = "경상북도 김천시 대곡동";
  assert.equal(await page.$eval("#feedback-location-status", (e) => e.textContent), place);
  assert.equal(await page.evaluate(() => localStorage.getItem("sepol.neighborhood.v1")), null);
  await page.click("#feedback-policy");
  await page.type("#feedback-policy", "김천");
  const id = await page.$eval(
    '#policy-choices [data-pick]',
    (e) => e.dataset.pick,
  );
  assert.match(id, /^(local-|biz-)/);
  await page.click("#policy-choices [data-pick]");
  const publication = await page.$eval("#feedback-policy-date", (e) => e.textContent);
  assert.match(publication, /(정책 발표·공고일|기업마당 등록일) 2026/);
  await page.type("#feedback-title", "자동 UI 검증용 공개 의견");
  await page.type(
    "#feedback-content",
    "실제 정책과 연결되는 로컬 검증 의견입니다. <script>window.__xss=1</script> 내용은 텍스트로 표시되어야 합니다.",
  );
  await page.click("[data-poll-toggle]");
  await page.type("[name=question]","어떤 방법을 선호하시나요?");
  const opts=await page.$$("[name=option]");
  await opts[0].type("첫 번째");await opts[1].type("두 번째");
  const submit="#feedback-form [type=submit]";
  const grey=await page.$eval(submit,b=>getComputedStyle(b).backgroundColor);
  assert.equal(await page.$eval(submit,b=>b.disabled),true);
  await page.click("[name=consent]");
  await page.waitForFunction(g=>getComputedStyle(document.querySelector("#feedback-form [type=submit]")).backgroundColor!==g,{timeout:2000},grey);
  await page.click("[name=consent]");
  assert.equal(await page.$eval(submit,b=>b.disabled),true);
  await page.click("[name=consent]");
  await page.screenshot({path:path.join(output,"poll-write.png"),fullPage:true});
  const posting = page.waitForRequest(
    (r) => r.method() === "POST" && r.url().endsWith("/app/api/feedback"),
  );
  posting.catch(()=>{});
  await page.$eval(submit,b=>b.scrollIntoView({behavior:"instant",block:"center"}));
  await page.click("#feedback-form [type=submit]");
  await page.waitForFunction(()=>document.querySelector(".receipt") || document.querySelector("#form-status")?.textContent && !document.querySelector("#form-status").textContent.includes("저장 중"),{timeout:6000});
  if(!await page.$(".receipt")) throw Error(await page.$eval("#form-status",e=>e.textContent));
  submittedId = (
    await page.$eval(".receipt code", (e) => e.textContent)
  ).replace("접수 번호: ", "");
  assert.match(submittedId, /^[a-f0-9-]{36}$/);
  const posted = JSON.parse(await (await posting).fetchPostData());
  assert.equal(posted.neighborhoodCode, "4715059500");
  assert.deepEqual(Object.keys(posted).sort(), [
    "consent", "content", "neighborhoodCode", "policyId", "poll", "requestId", "title",
  ]);
  assert.equal(await page.$eval(".receipt .feedback-place", (e) => e.textContent), place);
  assert.match(await page.$eval(".receipt", (e) => e.textContent), new RegExp(publication.replaceAll(".", "\\.")));
  await page.click(".receipt [data-view=opinions]");
  await page.waitForSelector(".feedback-item");
  assert.equal(await page.$eval(".feedback-item .feedback-place", (e) => e.textContent), place);
  assert.equal(await page.evaluate(() => window.__xss), undefined);
  assert.match(
    await page.$eval(".feedback-item", (e) => e.textContent),
    /<script>/,
  );
  await page.click("[data-choice]");
  await page.waitForSelector("[data-choice]:disabled",{timeout:6000});
  await page.click("[data-comments]");
  await page.waitForFunction(()=>!document.querySelector(".thread").dataset.busy);
  await page.type(".comment-form textarea","댓글 테스트 <b>문자</b>");
  await page.click(".comment-form input");
  await page.click(".comment-form button");
  await page.waitForSelector(".comment [data-remove]",{timeout:6000});
  await page.reload({waitUntil:"networkidle0"});
  await page.waitForSelector("[data-choice]:disabled");
  await page.click("[data-comments]");
  await page.waitForSelector(".comment [data-remove]");
  assert.match(await page.$eval(".comment p",p=>p.innerText),/<b>문자/);
  await page.screenshot({path:path.join(output,"poll-comments.png"),fullPage:true});
  const checks=await page.evaluate(async id=>{
    const path="/app/api/feedback/"+id;
    const headers={Authorization:"Bearer "+localStorage.getItem("sepol.feedback.author.v1"),"Content-Type":"application/json"};
    const repeat=await fetch(path+"/votes",{method:"POST",headers,body:JSON.stringify({choice:1})}).then(r=>r.json());
    headers.Authorization="Bearer "+"c".repeat(64);
    const deletion=await fetch(path+"/comments?id="+document.querySelector("[data-remove]").dataset.remove,{method:"DELETE",headers});
    return [repeat.duplicate,repeat.poll.counts,deletion.status];
  },submittedId);
  assert.deepEqual(checks,[true,[1,0],404]);
  page.once("dialog",dialog=>dialog.accept());
  await page.click("[data-remove]");
  await page.waitForFunction(()=>!document.querySelector(".comment"));
  results.push("투표 생성·중복 방지, 댓글 등록·재조회·작성자 삭제, 동의 전 비활성화");
  const attempted = await page.evaluate(async (id) => {
    const token = "a".repeat(64);
    const headers = { Authorization: "Bearer " + token };
    const list = await fetch("/app/api/feedback", { headers }).then((r) => r.json());
    const row = list.items.find((p) => p.id === id);
    const deletion = await fetch("/app/api/feedback/" + id, { method: "DELETE", headers });
    return { own: row.can_delete, status: deletion.status, published: row.policy_published_at,
      secretExposed: "author_hash" in row };
  }, submittedId);
  assert.equal(attempted.own, false);
  assert.equal(attempted.status, 404);
  assert.equal(attempted.secretExposed, false);
  assert.match(attempted.published, /^2026-\d\d-\d\d$/);
  page.once("dialog", (dialog) => dialog.accept());
  await page.click("[data-action=delete-feedback]");
  await page.waitForFunction(() => !document.querySelector("[data-action=delete-feedback]"));
  assert.equal(await page.evaluate(async (id) => {
    const list = await fetch("/app/api/feedback").then((r) => r.json());
    return list.items.some((p) => p.id === id);
  }, submittedId), false);
  results.push("정책·지역 직접 선택, 공고일 표시, 작성자만 삭제, 공개 내용 이스케이프");
  await page.setRequestInterception(true);
  page.on("request", (r) =>
    r.url().startsWith("https://tile.openstreetmap.org/")
      ? r.abort()
      : r.continue(),
  );
  for (const width of [375, 390, 768, 1280]) {
    await page.setViewport({ width, height: 900 });
    for (const view of [
      "discover",
      "map",
      "compare",
      "sources",
      "opinions",
      "write",
    ]) {
      await page.goto(`${base}/app/?view=${view}`, {
        waitUntil: "networkidle0",
      });
      await page.waitForSelector("#workspace > :not(.loading-state)");
      const overflow = await page.evaluate(() => ({
        doc: document.documentElement.scrollWidth,
        viewport: innerWidth,
      }));
      assert.ok(
        overflow.doc <= overflow.viewport + 1,
        `${view} overflow ${width}: ${JSON.stringify(overflow)}`,
      );
    }
    if (width === 390) {
      await page.goto(`${base}/app/`, { waitUntil: "networkidle0" });
      await page.screenshot({
        path: path.join(output, "sepol-mobile.png"),
        fullPage: true,
      });
    }
  }
  results.push("6개 화면 × 4개 너비(375/390/768/1280) 문서 가로 넘침 없음");
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto(`${base}/app/`, { waitUntil: "networkidle0" });
  await page.evaluate(() => {
    navigator.geolocation.getCurrentPosition = (_ok, fail) => fail({ code: 1 });
  });
  await page.click("[data-neighborhood=open]");
  await page.waitForSelector("[data-neighborhood=locate]");
  await page.click("[data-neighborhood=locate]");
  assert.match(
    await page.$eval("#location-status", (e) => e.textContent),
    /허용되지/,
  );
  assert.ok(await page.$("#neighborhood-form"));
  results.push("위치 권한 거부 시 직접 선택 복구");
  await page.evaluate(() => {
    navigator.geolocation.getCurrentPosition = (ok) =>
      ok({ coords: { latitude: 37.5665, longitude: 126.978, accuracy: 30 } });
  });
  await page.click("[data-neighborhood=locate]");
  await page.waitForFunction(() =>
    document
      .querySelector("#neighborhood-bar")
      .textContent.includes("서울특별시 중구"),
  );
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("sepol.neighborhood.v1")),
  );
  assert.equal(saved.method, "location");
  assert.equal(saved.latitude, undefined);
  assert.equal(saved.longitude, undefined);
  results.push(
    "모의 위치 승인→브라우저 내부 행정동 판별·자동 기본 화면·정확 좌표 미저장",
  );
  await page.screenshot({
    path: path.join(output, "sepol-neighborhood.png"),
    fullPage: true,
  });
  await page.click("[data-neighborhood=open]");
  await page.waitForSelector("[data-neighborhood=locate]");
  await page.evaluate(() => {
    navigator.geolocation.getCurrentPosition = (ok) =>
      ok({ coords: { latitude: 37.5665, longitude: 126.978, accuracy: 8000 } });
  });
  await page.click("[data-neighborhood=locate]");
  await page.waitForFunction(() =>
    document
      .querySelector("#location-status")
      ?.textContent.includes("확정하지"),
  );
  results.push("큰 측정 오차 시 동네 자동 확정 보류");
  await page.click('[data-neighborhood=close]');
  await page.evaluateOnNewDocument(() => {
    window.__locationCalls=0;
    navigator.geolocation.getCurrentPosition=ok=>{window.__locationCalls++;ok({coords:{latitude:37.5665,longitude:126.978,accuracy:30}});};
    navigator.permissions.query=async()=>({state:'granted'});
  });
  await page.reload({waitUntil:'networkidle0'});
  await page.waitForFunction(()=>window.__locationCalls===1&&document.querySelector('#neighborhood-bar').textContent.includes('서울특별시 중구'));
  results.push('이전에 위치를 승인한 브라우저의 재방문 자동 동네 설정(모의 권한)');
  await page.click('[data-neighborhood=open]');
  await page.waitForFunction(()=>document.querySelector('#neighborhood-province').options.length>2);
  await page.select('#neighborhood-province','경기도');await page.select('#neighborhood-district','가평군');
  const manualTown=await page.$$eval('#neighborhood-town option',els=>els.find(e=>e.textContent==='가평읍')?.value);
  await page.select('#neighborhood-town',manualTown);await page.click('#neighborhood-form [type=submit]');
  await page.reload({waitUntil:'networkidle0'});
  assert.match(await page.$eval('#neighborhood-bar',e=>e.textContent),/가평읍/);
  assert.equal(await page.evaluate(()=>window.__locationCalls),0);
  results.push('수동 변경 후에는 자동 위치가 선택한 동네를 덮어쓰지 않음');
  assert.deepEqual(errors, []);
  await fs.writeFile(
    path.join(output, "ui-results.json"),
    JSON.stringify(
      {
        checkedAt: new Date().toISOString(),
        results,
        errors,
        submittedId,
        onlyLocalWrites: true,
        locationTests:
          "mock coordinates only; user browser permissions unchanged",
      },
      null,
      2,
    ),
  );
  console.log(JSON.stringify({ results, errors, submittedId }, null, 2));
} finally {
  await browser.close();
  if (submittedId) {
    const { spawnSync } = await import("node:child_process");
    const r = spawnSync(
      process.execPath,
      [
        "scripts/wrangler.mjs",
        "d1",
        "execute",
        "APP_DB",
        "--local",
        "--persist-to",
        ".wrangler/state",
        "--command",
        `DELETE FROM civic_feedback_v2 WHERE id='${submittedId}'`,
      ],
      { stdio: "pipe", encoding: "utf8" },
    );
    if (r.status !== 0)
      throw Error("Local test cleanup failed: " + r.stdout + r.stderr);
  }
}
