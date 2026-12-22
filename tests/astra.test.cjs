"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {modelArgs} = require("../scripts/run-pipeline.cjs");
test("Astra defaults and explicit model selection",()=>{
  assert.deepEqual(modelArgs({}),["--model","gpt-6.3-astra"]);
  assert.deepEqual(modelArgs({GFK_CODEX_MODEL:" inherit "}),[]);
  assert.deepEqual(modelArgs({GFK_CODEX_MODEL:"custom-v1"}),["--model","custom-v1"]);
  assert.throws(()=>modelArgs({GFK_CODEX_MODEL:"--search"}),/GFK_CODEX_MODEL/);
});
