import test from "node:test";
import assert from "node:assert/strict";
import {getCatalog} from "../src/catalog.js";
import {regionalPolicies} from "../src/regional-support.js";
import {localNotices,readLatestNotices} from "../src/policy-directory.js";
import {noticeMatchesArea} from "../src/notice-areas.js";
import {regionPolicies,visibleNotices,nationalDirectory,matchesSearch,rowProvince} from "../public/app/discovery.js";
import index from "../public/app/regions/index.json" with {type:"json"};

const policies=[...getCatalog().policies,...regionalPolicies];
const byDistrict=[...new Map(index.regions.map(r=>[r.province+r.district,r])).values()];
test("support listings retain official IDs, registration dates and source region",()=>{
  assert.equal(regionalPolicies.length,new Set(regionalPolicies.map(p=>p.id)).size);
  assert.equal(new Set(regionalPolicies.map(p=>p.province)).size,new Set(index.regions.map(r=>r.province)).size);
  for(const p of regionalPolicies){
    assert.ok(p.period&&p.publishedAt&&p.mapArea?.province===p.province);
    assert.equal(new URL(p.sourceUrl).hostname,"www.bizinfo.go.kr");
    assert.equal(new URL(p.sourceUrl).searchParams.get("pblancId"),p.id.slice(4));
    assert.match(p.publishedAt,/^\d{4}-\d\d-\d\d$/);
  }
});

test("all districts have province or district policies and never another district's notices",()=>{
  for(const home of byDistrict){
    const rows=regionPolicies(policies,home);
    assert.ok(rows.length>0 && rows.length<=4,home.label);
    for(const p of rows){
      assert.equal(rowProvince(p),home.province);
      if(p.district)assert.ok(home.district.startsWith(p.district));
    }
    for(const notice of visibleNotices(null,localNotices,home)){
      assert.ok(noticeMatchesArea(notice,home.province,home.district),home.label);
    }
  }
});

test("Gimcheon, Sangju and Geoje show municipal support first, catalog can find featured entries",()=>{
  for(const district of ["김천시","상주시","거제시"]){
    const home=byDistrict.find(r=>r.district===district);
    const featured=regionPolicies(policies,home);
    const latest=visibleNotices(null,localNotices,home);
    assert.equal(featured[0].district,district);
    const args={policies,notices:localNotices,featured,latest,query:"",type:"all"};
    const rows=nationalDirectory(args);
    const union=[...featured,...latest,...rows];
    assert.equal(union.length,policies.length+localNotices.length);
    assert.equal(new Set(union.map(p=>p.id)).size,union.length);
    assert.ok(nationalDirectory({...args,query:district}).includes(featured[0]));
    assert.ok(nationalDirectory({...args,province:home.province,type:"notice"}).every(p=>p.id.startsWith("local-")&&rowProvince(p)===home.province));
  }
  assert.ok(matchesSearch(regionPolicies(policies,byDistrict.find(r=>r.district==="김천시"))[0],"김천 맑은 공기"));
});
test("ambiguous districts, non-autonomous districts and offline fallback",async()=>{
  assert.ok(localNotices.every(p=>p.mapArea));
  assert.ok(noticeMatchesArea({region:"경기도 안산시"},"경기도","안산시상록구"));
  assert.equal(noticeMatchesArea({region:"경상남도 고성군"},"강원특별자치도","고성군"),false);
  const saved=globalThis.fetch;
  try{
    globalThis.fetch=async()=>{throw Error("offline");};
    const result=await readLatestNotices(null,{province:"경상북도",district:"김천시",refresh:true});
    assert.equal(result.status,"stale");
    assert.ok(result.items.length&&result.items.every(p=>p.region==="경상북도 김천시"));
  }finally{globalThis.fetch=saved;}
});
