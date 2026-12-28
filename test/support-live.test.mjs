import {test} from "node:test";
import assert from "node:assert/strict";
import {readSupport,lookupSupport} from "../src/support-live.js";

test("support refresh bypasses both caches, handles a new year, isolates fallback and restores saved IDs", async()=>{
  const cache=new Map();
  const db={prepare(){return {run:async()=>{},bind:(id,payload)=>({id,payload,first:async()=>cache.get(id)})}},
    batch:async statements=>statements.forEach(s=>cache.set(s.id,s))};
  const saved=globalThis.fetch;
  const scope={province:"경상북도",district:"김천시"};
  let calls=0;
  try{
    globalThis.fetch=async (url,opts)=>{
      if(url.includes("Detail.do"))return new Response('<span class="s_title">사업개요</span><div>개요 ☞ 소상공인 ☞ 시설비 지원</div>');
      calls++;
      const city=new URL(url).searchParams.get("keyword");
      if(city && calls>4)throw Error("offline");
      assert.equal(opts.cache,"no-store");
      return new Response('<tr><td>1</td><td>금융</td><td><a href="?pblancId=PBLN_00000000000000'+calls+'">[경북] '+(city||"2027년")+' 지원사업</a></td><td>상시</td><td>경상북도</td><td>직접수행</td><td>2027-01-01</td></tr>');
    };
    const initial=await readSupport(db,scope);
    assert.equal(initial.items.length,2);
    assert.equal(initial.items[0].summary,'시설비 지원');
    assert.equal(initial.items[0].district,"김천시");
    assert.deepEqual(await readSupport(db,scope),initial);
    assert.equal(calls,2);
    const next=await readSupport(db,{...scope,refresh:true});
    assert.equal(calls,4);
    assert.notEqual(initial.items[0].id,next.items[0].id);
    assert.deepEqual(await lookupSupport(db,initial.items[0].id),initial.items[0]);
    const partial=await readSupport(db,{...scope,refresh:true});
    assert.equal(partial.status,"partial");
    assert.deepEqual(partial.items[0],next.items[0]);
    globalThis.fetch=async()=>new Response("Data Access Fail");
    assert.equal((await readSupport(db,{...scope,refresh:true})).status,"stale");
    await assert.rejects(readSupport(db,{province:"경상남도",district:"김천시"}));
  }finally{globalThis.fetch=saved;}
});
