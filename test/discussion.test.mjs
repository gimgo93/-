import test from "node:test";
import assert from "node:assert/strict";
import { parsePoll, pollResult } from "../src/discussion.js";

test("a poll is optional and accepts two to six distinct trimmed options",()=>{
  assert.equal(parsePoll(undefined),null);
  const question="질문";
  for(const options of [[],["1"],["동의"," 동의 "],["","2"],[1,2],Array.from("1234567"),["1","가".repeat(51)]]){
    assert.equal(parsePoll({question,options}),false);
  }
  assert.deepEqual(parsePoll({question,options:[" 하나 ","둘"]}),{question,options:["하나","둘"]});
});

test("public tallies include empty options without disclosing voters",()=>{
  assert.deepEqual(pollResult({question:"선택",options:'["가","나"]',choice:0,counts:'{"0":2}',author:"private"}),
    {question:"선택",options:["가","나"],choice:0,counts:[2,0]});
});
