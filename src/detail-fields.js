// Optional detail pages must never prevent the official list from rendering.
export async function enrich(item,parse,previous){
  const fallback=previous?.id===item.id && previous.title===item.title ? {...previous,...item} : item;
  try{
    const cache=globalThis.caches?.default;
    const key=new Request("https://ageclan.com/app/internal-cache/fields-v2/"+item.id);
    const hit=await cache?.match(key);
    if(hit)return {...item,...await hit.json()};
    const res=await fetch(item.sourceUrl,{headers:{Accept:"text/html","User-Agent":"sepol/2.0 (+https://ageclan.com/app/)"},cache:"no-store",signal:AbortSignal.timeout(3900)});
    if(!res.ok)return fallback;
    const html=await res.text();
    if(html.length>1500000)return fallback;
    const fields=parse(html,item);
    if(!fields||!Object.keys(fields).length)return fallback;
    if(cache)await cache.put(key,Response.json(fields,{headers:{"Cache-Control":"public,max-age=3600"}})).catch(()=>{});
    return {...item,...fields};
  }catch{return fallback;}
}

export function plain(html=""){
  return html.replace(/<[^>]*>/g," ").replace(/&(#x[\da-f]+|#\d+|\w+);/gi,(v,e)=>{
    if(!e.startsWith("#"))return ({amp:"&",lt:"<",gt:">",quot:'"',apos:"'",nbsp:" ",middot:"·"})[e]??v;
    const hex=e[1].toLowerCase()==="x";
    const n=parseInt(e.slice(hex?2:1),hex?16:10);
    return n<=0x10ffff?String.fromCodePoint(n):v;
  }).replace(/\s+/g," ").trim();
}
function short(s,n=230){
  return s.length>n?s.slice(0,n).trimEnd()+"…":s;
}
function iso(y,m,d){
  const s=[y,m.padStart(2,"0"),d.padStart(2,"0")].join("-");
  return Number.isFinite(Date.parse(s))&&new Date(s).toISOString().startsWith(s)?s:null;
}
export function noticeFields(html,item){
  if(!html.includes('name="sgLmPpSeq" value="'+item.id.slice(6)+'"'))return {};
  const department=plain(html.match(/<span class="label_tit">부서<\/span>\s*<span[^>]*>([\s\S]*?)<\/span>/)?.[1]);
  const body=plain(html.match(/<div class="detailContent">([\s\S]*?)<\/div>/)?.[1]);
  const fields={};
  if(department && department!=="-")fields.department=short(department,80);
  const match=body.replace(/\s+/g,"").match(/(?:예고기간|입법예고일정)[:：]?(\d{4})[.년/-](\d{1,2})[.월/-](\d{1,2})[.일]?(?:\([월화수목금토일]\))?[~∼～–-](?:(\d{4})[.년/-])?(?:(\d{1,2})[.월/-])?(\d{1,2})(?!\d)/);
  if(match){
    const [,y,m,d,y2,m2,d2]=match;
    const start=iso(y,m,d),end=iso(y2||y,m2||m,d2);
    if(start&&end&&start<=end)fields.period=start+" ~ "+end;
  }
  const kind=item.title.replace(/\s/g,"").match(/전부개정|일부개정|폐지|제정|개정/)?.[0];
  if(kind)fields.action=kind;
  else if(/제정\s*이유/.test(body))fields.action="제정";
  const main=body.match(/(?:\d+[.)]\s*(?:제정|개정)\s*이유\s*[:：]?|(?:주요\s*내용|개정\s*이유|제정\s*이유)\s*[:：])\s*(.{10,240})/)?.[1];
  if(main&&!/^(붙임|첨부|별첨)/.test(main))fields.summary=short(main.split(/(?:의견\s*제출|붙임|첨부파일)/)[0]);
  return fields;
}

export function supportFields(html){
  const block=html.match(/<span class="s_title">\s*사업개요\s*<\/span>\s*<div[^>]*>([\s\S]*?)<\/div>/)?.[1];
  if(!block)return {};
  const [intro,target,benefit]=plain(block).split("☞").map(s=>s.trim());
  const method=plain(html.match(/<span class="s_title">\s*사업신청 방법\s*<\/span>\s*<div[^>]*>([\s\S]*?)<\/div>/)?.[1]);
  return {
    ...(intro?{overview:short(intro)}:{}),
    ...(target&&benefit?{audience:short(target)}:{}),
    ...(benefit||intro?{summary:short(benefit||intro)}:{}),
    ...(method?{method:short(method)}:{})
  };
}
