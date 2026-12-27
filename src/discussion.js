// Idempotent initialization for existing D1 deployments. No changes to legacy rows.
const schema = [
  "CREATE TABLE IF NOT EXISTS civic_polls (post TEXT PRIMARY KEY, question TEXT NOT NULL, options TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS civic_votes (post TEXT NOT NULL, voter TEXT NOT NULL, choice INTEGER NOT NULL, PRIMARY KEY(post,voter))",
  "CREATE TABLE IF NOT EXISTS civic_comments (seq INTEGER PRIMARY KEY AUTOINCREMENT, post TEXT NOT NULL, author TEXT NOT NULL, body TEXT NOT NULL, created TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS civic_comments_post ON civic_comments(post,seq)",
  `CREATE TRIGGER IF NOT EXISTS civic_discussion_cleanup AFTER UPDATE OF deleted_at ON civic_feedback_v2
   WHEN NEW.deleted_at IS NOT NULL BEGIN
     DELETE FROM civic_comments WHERE post=NEW.id;
     DELETE FROM civic_votes WHERE post=NEW.id;
     DELETE FROM civic_polls WHERE post=NEW.id;
   END`,
];
let ready;
export async function ensureDiscussion(db) {
  if(ready) return;
  await db.batch(schema.map(sql=>db.prepare(sql)));
  ready=true;
}

export function parsePoll(value) {
  if (value == null) return null;
  const question = typeof value.question==="string" ? value.question.trim() : "";
  if(!question || question.length>100 || !Array.isArray(value.options) ||
    value.options.length<2 || value.options.length>6) return false;
  const options=value.options.map(v=>typeof v==="string"?v.trim():"");
  if(options.some(v=>!v||v.length>50) || new Set(options.map(v=>v.normalize().toLowerCase())).size!==options.length) return false;
  return {question,options};
}

export function pollResult(row) {
  if(!row.question) return null;
  const counts=JSON.parse(row.counts||"{}");
  return {question:row.question,options:JSON.parse(row.options),choice:row.choice,
    counts:JSON.parse(row.options).map((_,i)=>counts[i]??0)};
}

export const pollFields = `p.question,p.options,
 (SELECT choice FROM civic_votes WHERE post=f.id AND voter=?) AS choice,
 (SELECT json_group_object(choice,n) FROM
   (SELECT choice,count(*) n FROM civic_votes WHERE post=f.id GROUP BY choice)) AS counts`;

export async function discussion(db,post,kind,method,author,input,url,json) {
  const exists=await db.prepare("SELECT 1 FROM civic_feedback_v2 WHERE id=? AND deleted_at IS NULL").bind(post).first();
  if(!exists) return json({error:"삭제되었거나 존재하지 않는 의견이에요"},404);
  if(kind==="votes"){
    if(method!=="POST") return json({error:"지원하지 않는 요청이에요"},405);
    if(!Number.isInteger(input?.choice)||input.choice<0||input.choice>5)
      return json({error:"투표 항목을 선택해 주세요"},400);
    const [insert,row]=await db.batch([
      db.prepare(`INSERT OR IGNORE INTO civic_votes(post,voter,choice)
        SELECT post,?,? FROM civic_polls WHERE post=? AND json_array_length(options)>?`)
        .bind(author,input.choice,post,input.choice),
      db.prepare(`SELECT ${pollFields} FROM civic_feedback_v2 f JOIN civic_polls p ON f.id=p.post WHERE f.id=?`).bind(author,post)
    ]);
    const poll=row.results[0] && pollResult(row.results[0]);
    if(!poll||poll.choice==null) return json({error:"투표 항목을 확인해 주세요"},400);
    return json({poll,duplicate:!insert.meta.changes});
  }
  if(method==="GET"){
    const before=Number(url.searchParams.get("before")||Number.MAX_SAFE_INTEGER);
    if(!Number.isSafeInteger(before)||before<1) return json({error:"댓글 번호를 확인해 주세요"},400);
    const {results}=await db.prepare(`SELECT seq,body,created,coalesce(author=?,0) AS mine FROM civic_comments
      WHERE post=? AND seq<? ORDER BY seq DESC LIMIT 21`).bind(author,post,before).all();
    return json({items:results.slice(0,20),more:results.length>20});
  }
  if(method==="DELETE"){
    const seq=Number(url.searchParams.get("id"));
    if(!Number.isSafeInteger(seq)) return json({error:"댓글을 선택해 주세요"},400);
    const r=await db.prepare("DELETE FROM civic_comments WHERE post=? AND seq=? AND author=?").bind(post,seq,author).run();
    return r.meta.changes?json({deleted:true}):json({error:"삭제할 수 있는 댓글이 없어요"},404);
  }
  const body=typeof input?.body==="string"?input.body.trim():"";
  if(!body||body.length>500||input.consent!==true) return json({error:"공개할 댓글을 1~500자로 입력하고 동의해 주세요"},400);
  const result=await db.prepare(`INSERT INTO civic_comments(post,author,body,created)
    SELECT id,?,?,? FROM civic_feedback_v2 WHERE id=? AND deleted_at IS NULL`)
    .bind(author,body,new Date().toISOString(),post).run();
  return result.meta.changes?json({created:true},201):json({error:"삭제된 의견이에요"},404);
}
