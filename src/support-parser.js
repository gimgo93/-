import index from "../public/app/regions/index.json" with {type:"json"};

// Codes and short names from the public 기업마당 regional list.
export const labels = {
  "서울특별시":["서울",611], "부산광역시":["부산",626], "대구광역시":["대구",627],
  "인천광역시":["인천",628], "전남광주통합특별시":["전남광주",613], "대전광역시":["대전",630],
  "울산광역시":["울산",631], "세종특별자치시":["세종",569], "경기도":["경기",641],
  "강원특별자치도":["강원",642], "충청북도":["충북",643], "충청남도":["충남",644],
  "전북특별자치도":["전북",645], "경상북도":["경북",647], "경상남도":["경남",648],
  "제주특별자치도":["제주",650],
};
const districts=new Map();
for(const {province,district} of index.regions){
  if(!districts.has(province)) districts.set(province,new Set());
  districts.get(province).add(district.replace(/^(.+?시)\s*.+구$/,"$1"));
}
const text=value=>value.replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim()
  .replaceAll("&amp;","&").replaceAll("&quot;",'"').replaceAll("&#39;","'").replaceAll("&nbsp;"," ");
export function parseSupport(html,code,items){
  let n=0;
  for(const [row] of html.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)){
    const id=row.match(/[?&]pblancId=(PBLN_\d{15})\b/)?.[1];
    if(!id) continue;
    n++;
    const [,field,title,period,province,agency,registered]=[...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(m=>text(m[1]));
    if(!labels[province]||(code && labels[province][1]!==code)||!title.startsWith("["+labels[province][0]+"]")) continue;
    if(!/^20\d{2}-\d\d-\d\d$/.test(registered)||!period||!field||!agency) continue;
    const place=title.split("]")[1].trim().split(/\s+/)[0];
    const district=districts.get(province).has(place)?place:"";
    if(!district && (agency==="기초자치단체"||agency==="농업기술센터"||/^[가-힣]{2,5}[시군구](?:$|[·ㆍ,])/.test(place)))continue;
    items.set(id,{id,field,title,period,province,district,agency,registered});
  }
  return n;
}
