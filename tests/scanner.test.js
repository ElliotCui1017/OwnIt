import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {inventory,suggest,allowedPath} from "../public/project-scan.js";
import {projectChapters} from "../src/projects.js";
import {coach} from "../src/coaching.js";
import {analyze} from "../src/learning.js";
import {searchHints} from "../src/search-hints.js";

test("a selected bilingual glossary supplies local search terms and excluded glossaries supply none",async()=>{
  const files=Object.entries({"desk.md":"# 手册\n更次（roster）", "work.py":"def roster(day):\n    return day % 2\n"}).map(([name,s])=>({name,size:s.length,arrayBuffer:()=>Buffer.from(s)}));
  const {records}=await inventory(files);
  const [unit]=suggest(records,"我负责更次");
  assert.deepEqual(unit.glossary,["roster"]);
  assert.ok(unit.choices.some(c=>c.symbol==="roster"));
  const [without]=suggest(records.filter(f=>f.path==="work.py"),"我负责更次");
  assert.deepEqual(without.glossary,[]);assert.ok(without.weak);
});

test("semantic lookup sends only the original goal and rejects oversized or malformed output",async()=>{
  let calls=0;
  const ask=async(_instruction,data)=>{calls++;assert.deepEqual(data,{goal:"How does this change?"});return {phrases:["condition","boundary"]};};
  await assert.rejects(searchHints({goal:"How does this change?",source:"unselected"},ask));
  assert.equal(calls,0);
  assert.deepEqual(await searchHints({goal:"How does this change?"},ask),{phrases:["condition","boundary"]});
  await assert.rejects(searchHints({goal:"Try again"},async()=>({phrases:["a".repeat(81)]})));
  await assert.rejects(searchHints({goal:"Try again"},async()=>({phrases:["good"],decision:"invented"})));
  assert.equal(calls,1);
});

test("excluded paths are skipped before reading and ambiguous multi-file identities are held",async()=>{
  const files=Object.entries({"main.js":"import './a/rules.js';\nimport './gone.js';","a/rules.js":"export const limit=2;","b/rules.js":"export const limit=3;",
    ".git/file.js":"skip","settings.py":"skip","application-prod.yml":"skip","deploy/service.yaml":"skip","nested/.env":"skip","node_modules/p/index.js":"skip","build/app.js":"skip",
    "notes.md":'password="EXAMPLE_VALUE_12345678"'}).map(([path,text])=>({webkitRelativePath:"root/"+path,name:path.split("/").at(-1),size:text.length,
      arrayBuffer(){assert.ok(allowedPath(path));return new TextEncoder().encode(text);}}));
  const selected=await inventory(files,true);
  assert.deepEqual(selected.records.map(f=>f.path),["a/rules.js","b/rules.js","main.js"]);
  assert.deepEqual(selected.records[2].refs,["a/rules.js"]);
  assert.deepEqual(selected.records[2].missing,["./gone.js"]);
  assert.ok(selected.records.every(f=>f.hash.length===64));
  const flat=await inventory(files.slice(0,3));
  assert.equal(flat.skipped.duplicate,2);assert.deepEqual(flat.records.map(f=>f.path),["main.js"]);
  const plan=suggest(selected.records,"Explain limit");
  assert.ok(plan.length<=3 && plan.length>0);
  assert.ok(plan.every(u=>u.parts.length<=4 && u.parts.every(p=>p.text.length<=12000)));
});

test("historical tutor oversimplification is withheld; the measured counterexample binds to the complete source guard",async()=>{
  const chapter=projectChapters.get("project-v191-provider");
  const s=await analyze(chapter.artifact,()=>chapter.map);
  const input={index:0,request:"What does finish_reason mean in the adapter? Explain using a different everyday example."};
  const response=file=>JSON.parse(readFileSync(new URL("../experiments/"+file,import.meta.url),"utf8")).response;
  const old=response("project-tutor.json"), next=response("boundary-tutor.json");
  await assert.rejects(coach(s,input,()=>old),/remaining source condition/);
  assert.equal(s.concepts[0].coaching,undefined);
  await assert.rejects(coach(s,input,()=>({...next,sourceQuote:next.sourceQuote+" invented"})),/incomplete explanation/);
  await assert.rejects(coach(s,input,()=>({...next,counterexample:{...next.counterexample,line:1}})),/remaining source condition/);
  let calls=0;
  await coach(s,input,(_instructions,data)=>{calls++;assert.ok(data.remainingChecks.some(c=>c.line===next.counterexample.line));return next;});
  assert.equal(calls,1);
  const [lesson]=s.concepts[0].coaching;
  assert.equal(lesson.sourceQuote,next.sourceQuote);
  assert.match(lesson.boundary.quote,/!choice.message.content.trim/);
  assert.ok(s.source.includes(lesson.boundary.quote));
  assert.equal(s.concepts[0].history.length,0);
});

test("a named helper supplies context without imposing a study prerequisite",async()=>{
  const source={
    "reader.py":"from .units import scale as to_units\nfrom .unrelated import render\ndef charge(hours):\n    return to_units(hours) * 4\n",
    "units.py":"def scale(hours):\n    return hours / 2\n",
    "unrelated.py":"def render(x):\n    return str(x)\n",
  };
  const files=Object.entries(source).map(([name,text])=>({name,size:text.length,webkitRelativePath:"meter/"+name,arrayBuffer:()=>new TextEncoder().encode(text)}));
  const {records}=await inventory(files,true);
  const [unit,other]=suggest(records,"Explain charge; explain render");
  assert.equal(unit.symbol,"charge");
  assert.deepEqual(unit.parts.map(p=>p.path),["reader.py","units.py"]);
  assert.deepEqual(unit.requires,[]);assert.ok(unit.foundation.includes("to_units"));
  assert.ok(!unit.goal.includes("render"));assert.equal(other.symbol,"render");
  assert.equal(unit.parts[0].text,"def charge(hours):\n    return to_units(hours) * 4");
});

test("six running-source responsibilities resolve current excerpts without opening learner sessions",async()=>{
  const {currentRole,currentRoles}=await import("../src/current-project.js");
  const {confirmedPlan,selectedInput}=await import("../src/project-recipes.js");
  assert.equal(currentRoles().length,6);
  for(const {key} of currentRoles()){
    const role=await currentRole(key);
    const [unit]=confirmedPlan([{...role,requires:[]}]);
    const material=selectedInput(unit);
    assert.ok(role.parts.every(p=>p.hash.length===64 && p.text===role.records.find(f=>f.path===p.path).text.split("\n").slice(p.start-1,p.end).join("\n")));
    assert.equal(unit.session,undefined);assert.equal(material.goal,role.goal);
    assert.ok(role.foundation);
    if(key==="provider"){
      assert.match(material.source,/tool_choice/);assert.match(material.related[0].text,/finish_reason/);
      assert.notEqual(material.name,material.related[0].label);
      assert.throws(()=>confirmedPlan([{...role,requires:[],parts:[role.parts[0],role.parts[0]]}]));
    }
  }
  await assert.rejects(currentRole("../.env"));
});
