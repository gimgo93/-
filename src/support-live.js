import {enrich,supportFields} from "./detail-fields.js";
import {labels,parseSupport} from "./support-parser.js";
import {regionalPolicies,supportPolicy,supportRetrievedAt} from "./regional-support.js";
import {isOfficialArea} from "./notice-areas.js";

const base="https://www.bizinfo.go.kr/sii/siia/selectSIIA200View.do";
const ready=new WeakSet();
async function init(db){
  if(!db||ready.has(db))return;
  await db.prepare("CREATE TABLE IF NOT EXISTS support_cache (id TEXT PRIMARY KEY, payload TEXT NOT NULL, checked TEXT NOT NULL)").run();
  ready.add(db);
}
async function get(db,id){
  if(!db)return null;
  await init(db);
  const row=await db.prepare("SELECT payload FROM support_cache WHERE id=?").bind(id).first();
  return row?JSON.parse(row.payload):null;
}
export async function lookupSupport(db,id){
  if(!/^biz-PBLN_\d{15}$/.test(id))return null;
  return await get(db,id).catch(()=>null)??regionalPolicies.find(p=>p.id===id);
}

async function fetchList(code,city,page=1){
  const params=new URLSearchParams({schEndAt:"N",cpage:String(page)});
  if(code) params.set("schAreaDetailCodes",code+"0000");
  if(city) for(const [key,value] of Object.entries({condition:"searchPblancNm",condition1:"AND",keyword:city,preKeywords:city}))params.set(key,value);
  const r=await fetch(base+"?"+params,{cache:"no-store",signal:AbortSignal.timeout(8500),headers:{Accept:"text/html"}});
  if(!r.ok)throw Error("source unavailable");
  const html=await r.text();
  if(html.length>1500000)throw Error("oversize");
  const items=new Map();
  const count=parseSupport(html,code,items);
  if(!count&&!html.includes("등록된 게시물이 없습니다"))throw Error("unexpected response");
  if(!code && items.size<4 && page<3 && count===15){
    const next=await fetchList(code,city,page+1);
    for(const item of next)items.set(item.id,item);
  }
  return [...items.values()];
}
async function load(db,province,city,refresh){
  const key="v2:list:"+province+":"+city;
  const cached=await get(db,key).catch(()=>null);
  if(!refresh && cached && Date.now()-Date.parse(cached.fetchedAt)<600000)return cached;
  try{
    const entries=await fetchList(labels[province]?.[1],city);
    const fetchedAt=new Date().toISOString();
    const rows=entries.filter(p=>!province || (p.province===province && p.district===city))
      .map(p=>supportPolicy(p,fetchedAt)).sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)||b.id.localeCompare(a.id));
    const items=await Promise.all(rows.map((p,i)=>i<4?enrich(p,supportFields,cached?.items.find(old=>old.id===p.id)):p));
    const result={status:"live",fetchedAt,items};
    if(db){
      await init(db);
      const put=(id,value)=>db.prepare("INSERT INTO support_cache(id,payload,checked) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,checked=excluded.checked WHERE checked<excluded.checked").bind(id,JSON.stringify(value),fetchedAt);
      await db.batch([put(key,result),...items.map(p=>put(p.id,p))]);
    }
    return result;
  }catch{
    return {status:"stale",fetchedAt:cached?.fetchedAt||supportRetrievedAt,items:cached?.items??regionalPolicies.filter(p=>!province||p.province===province&&p.district===city).slice(0,10)};
  }
}
export async function readSupport(db,{province="",district="",refresh=false}={}){
  if((province||district)&&(!labels[province]||!isOfficialArea(province,district)))throw Error("Invalid area");
  const city=district.replace(/\s/g,"").replace(/^(.+?시).+구$/,"$1");
  const parts=await Promise.all((city?[city,""]:[""]).map(name=>load(db,province,name,refresh)));
  const live=parts.filter(p=>p.status==="live");
  const items=[...new Map(parts.flatMap(p=>p.items).map(p=>[p.id,p])).values()];
  return {status:live.length===parts.length?"live":live.length?"partial":"stale",
    fetchedAt:(live.length?live:parts).map(p=>p.fetchedAt).sort().at(-1),items,
    sources:parts.map((p,i)=>({area:city&&!i?city:province||"전국",status:p.status,fetchedAt:p.fetchedAt}))};
}
