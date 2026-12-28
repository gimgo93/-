import snapshot from "../data/regional-support.json" with {type:"json"};
import { noticeArea } from "./notice-areas.js";

export const supportRetrievedAt = snapshot.retrievedAt;
export function supportPolicy(item, retrievedAt){
  const {id,title,field,period,registered,agency,province,district}=item;
  const region=[province,district].filter(Boolean).join(" ");
  const dates=period.match(/^(\d{4}-\d{2}-\d{2})\s*~\s*(\d{4}-\d{2}-\d{2})$/);
  return {
    kind:"support",id:"biz-"+id,title,province,district,region,agency,period,
    category:field, status:"지원사업", publishedAt:registered,
    sourceName:"기업마당", sourceTitle:title,
    sourceUrl:"https://www.bizinfo.go.kr/sii/siia/selectSIIA200Detail.do?pblancId="+id,
    summary:"신청기간 · "+period, audience:"지원 대상과 요건은 사업 공고에서 확인",
    statusNote:"등록일 기준 공고이며 신청 가능 여부는 원문에서 확인",
    reviewedAt:retrievedAt.slice(0,10), locations:[], mapArea:noticeArea({region,title}),
    ...(dates?{activeFrom:dates[1],deadlineAt:dates[2]}:{}),
  };
}
export const regionalPolicies = snapshot.items.map(item=>supportPolicy(item,supportRetrievedAt));
