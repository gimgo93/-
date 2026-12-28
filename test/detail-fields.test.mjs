import {test} from "node:test";
import assert from "node:assert/strict";
import {noticeFields} from "../src/detail-fields.js";
test("period is explicitly labeled and belongs to this notice",()=>{
  const item={id:"local-42",title:"규칙 일부개정안"};
  const parse=body=>noticeFields('<input name="sgLmPpSeq" value="42"><div class="detailContent">'+body+'</div>',item);
  assert.equal(parse("예고기간 : 2026. 12. 10. ~ 2026. 12. 15.").period,"2026-12-10 ~ 2026-12-15");
  assert.equal(parse("시행기간 2026.12.10 ~ 2026.12.15").period,undefined);
  assert.equal(parse("예고기간 2026.2.30 ~ 2026.3.15").period,undefined);
  assert.equal(parse("예고기간 2026.12.10 ~ 12.5").period,undefined);
  assert.equal(parse("예고기간 2026.12.10 ~ 12.15").action,"일부개정");
  assert.deepEqual(noticeFields('<input name="sgLmPpSeq" value="43">',item),{});
});
