import { coverageFor } from "./neighborhood.js?v=5";
import { comparePolicies } from "./policy-ranking.js?v=2";

export const newestFirst = (a,b) => b.publishedAt.localeCompare(a.publishedAt) || b.id.localeCompare(a.id);
export const isNotice = p=>p.id.startsWith("local-");
export const typeLabel = p=>isNotice(p)?"입법예고":p.kind==="support"?"지원사업":"정책";
export const rowProvince = p=>p.province || p.mapArea?.province || (p.geographyType?.startsWith("nation")?"전국":p.region.split(" ")[0]);

export function regionPolicies(policies,home) {
  const eligible=policies.filter(p=>!p.geographyType?.startsWith("nation") && (!home||coverageFor(p,home)));
  if(!home){
    const seen=new Set();
    return eligible.sort(newestFirst).filter(p=>{
      const key=rowProvince(p);
      if(seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0,4);
  }
  const priority = p=>p.kind==="support" ? (p.district?0:1)
    : coverageFor(p,home).startsWith("같은")?0:1;
  return eligible.sort((a,b)=>priority(a)-priority(b)||comparePolicies(a,b,home,newestFirst)).slice(0,4);
}

export function matchesArea(notice,home){
  if(!home)return true;
  const area=notice.mapArea;
  if(!area||area.province!==home.province) return false;
  if(!area.district)return home.province==="세종특별자치시";
  const district=home.district.replace(/\s/g,"");
  const target=area.district.replace(/\s/g,"");
  return district===target||district.replace(/^(.+?시).+구$/,"$1")===target;
}

export function visibleNotices(data,archive,home) {
  const live=(data?.items||[]).filter(p=>!home||matchesArea(p,home));
  if(live.length)return live.slice(0,6);
  return archive.filter(p=>matchesArea(p,home)).sort(newestFirst).slice(0,6);
}

const normalize = s=>s.toLowerCase().normalize().replace(/\s+/g,"");
export function matchesSearch(p,query){
  const text=normalize([p.title,p.summary,p.region,p.mapArea?.label,p.category,p.audience,p.reference,p.sourceTitle,p.sourceName,p.agency].join(" "));
  return query.trim().toLowerCase().normalize().split(/\s+/).every(term=>text.includes(term));
}

export function nationalDirectory({policies,notices,featured,latest,query,type,province,sort}) {
  const filtered=!!(query.trim()||type!=="all"||province);
  const shown=new Set(filtered?[]:[...featured,...latest].map(p=>p.id));
  const result=[...policies,...notices].filter(p=>{
    if(shown.has(p.id))return false;
    if(type==="notice"&&!isNotice(p)||type==="policy"&&isNotice(p))return false;
    if(province && rowProvince(p)!==province)return false;
    return !query.trim()||matchesSearch(p,query);
  });
  return result.sort(sort==="oldest"?(a,b)=>newestFirst(b,a):newestFirst);
}
