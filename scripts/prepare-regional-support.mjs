import { readFile, writeFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import {labels,parseSupport} from "../src/support-parser.js";
const items=new Map();
const parse=(html,code)=>parseSupport(html,code,items);
const folder=process.argv[2];
if(folder){
  for(const name of (await readdir(folder)).sort()){
    if(/^\d{3}-\d+\.html$/.test(name))parse(await readFile(join(folder,name),"utf8"),Number(name.slice(0,3)));
  }
}else{
  for(const [,code] of Object.values(labels)){
    for(let page=1;page<=5;page++){
      const url="https://www.bizinfo.go.kr/sii/siia/selectSIIA200View.do?schAreaDetailCodes="+code+"0000&schEndAt=N&cpage="+page;
      const r=await fetch(url,{signal:AbortSignal.timeout(10000)});
      if(!r.ok) throw Error("기업마당 "+r.status);
      const count=parse(await r.text(),code);
      await pause(1200);
      if(count<15) break;
    }
  }
}
const sorted=[...items.values()].sort((a,b)=>b.registered.localeCompare(a.registered)||b.id.localeCompare(a.id));
const counts=new Map();
const selected=sorted.filter(p=>{
  const key=p.province+" "+p.district;
  const count=counts.get(key)||0;
  counts.set(key,count+1);
  return count<(p.district?2:4);
});
const provinces=new Set(selected.map(p=>p.province));
console.log({rows:sorted.length,selected:selected.length,provinces:provinces.size,districts:counts.size-provinces.size});
if(provinces.size!==Object.keys(labels).length)throw Error("Missing regions, refusing incomplete update");
await writeFile(new URL("../data/regional-support.json",import.meta.url),JSON.stringify({
  retrievedAt:new Date().toISOString(),items:selected
},null,2)+"\n");
