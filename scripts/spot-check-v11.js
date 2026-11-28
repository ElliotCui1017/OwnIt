// Two bounded live checks outside the guided workshop. Reuse completed results.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { complete } from "../src/agentaus.js";
import { analyze } from "../src/learning.js";
import { coach } from "../src/coaching.js";
import { exercises } from "../src/exercises.js";
const directory = new URL("../.local/", import.meta.url);
mkdirSync(directory, {recursive:true});
const file = new URL("v11-spot.json", directory);
const report = existsSync(file) ? JSON.parse(readFileSync(file,"utf8")) : { synthetic:true, calls:[] };
const save = () => writeFileSync(file,JSON.stringify(report,null,2));
const observed = (stage) => (...args) => complete(...args, receipt => { report.calls.push({stage,...receipt}); save(); });
if (!report.imported) {
  if (report.calls.some(c => c.stage === "memo-import")) throw Error("Check the existing memo receipt before retrying.");
  report.imported = await analyze({
    name: "Fictional library delivery memo",
    goal: "Brief volunteers on when the weekly delivery should proceed and what to check",
    source: "Fictional library delivery memo. One van can carry 30 boxes per trip.\nA trip costs 60 credits to dispatch and 2 credits per box.\nThe weekly budget is 100 credits. Run at most one trip and never exceed the budget.\nThere are 24 confirmed boxes this week. Any boxes left at the library wait until the next week.\nThe route planner may draft the loading list. A volunteer checks both the budget and van capacity before dispatch.",
  }, observed("memo-import"));
  save();
}
if (!report.codeCoach) {
  if (report.calls.some(c => c.stage === "code-coaching")) throw Error("Check the existing teaching receipt before retrying.");
  const s = await analyze(exercises.cache.artifact, () => exercises.cache.map);
  await coach(s, {index:0, request:"What does a strict deadline mean? I get lost when two times are equal."}, observed("code-coaching"));
  report.codeCoach = s.concepts[0].coaching[0];
  save();
}
console.log("Saved independent memo map and cache teaching response.");
