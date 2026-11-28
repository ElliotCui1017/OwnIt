import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { buildServer } from "../src/server.js";
import { complete } from "../src/agentaus.js";
import { remainingChecks } from "../src/teaching-boundary.js";
import { projectChapters } from "../src/projects.js";

const live = process.argv.includes("--live-tutor");
const replay=process.argv.includes("--replay-boundary");
let replayed=0;
const receipt = {case:"OwnIt V1.9.1 public provider excerpt", language:"en", calls:0, answers:0};
const output = new URL("../.local/boundary-tutor-"+Date.now()+".json",import.meta.url);
const chapter = projectChapters.get("project-v191-provider");
const request = "What does finish_reason mean in the adapter? Explain using a different everyday example.";
let approved;
const server = buildServer({ask:async (instructions,data,schema) => {
  assert.ok((live || replay) && approved && !receipt.calls && !replayed);
  assert.deepEqual(JSON.parse(JSON.stringify(data)),approved);
  if(replay){replayed++;return JSON.parse(readFileSync(new URL("../experiments/boundary-tutor.json",import.meta.url),"utf8")).response;}
  mkdirSync(new URL("../.local/",import.meta.url),{recursive:true});
  writeFileSync(new URL("../.local/boundary-tutor-dispatch.json",import.meta.url),JSON.stringify({output:output.pathname}),{flag:"wx"});
  receipt.calls++;
  writeFileSync(output,JSON.stringify({...receipt,status:"dispatching"}),{flag:"wx"});
  const start=performance.now();
  try {
    const reply=await complete(instructions,data,schema,meta=>{receipt.model=meta.model;receipt.tokens=meta.tokens;receipt.finish=meta.finish;});
    receipt.response=reply;
    return reply;
  } finally {
    receipt.ms=Math.round(performance.now()-start);
    writeFileSync(output,JSON.stringify(receipt,null,2));
  }
}});
server.listen(0,"127.0.0.1");
await once(server,"listening");
const root="http://127.0.0.1:"+server.address().port;
let browser;
try {
  browser=await chromium.launch({channel:"chrome"});
  const page=await browser.newPage({viewport:{width:320,height:850}});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto(root);
  await page.getByRole("link",{name:"Projects",exact:true}).click();
  await page.getByRole("link",{name:/Learn the OwnIt project/}).click();
  await page.locator("#pathGoal").selectOption("history");
  const keys=()=>page.locator("[data-unit]").evaluateAll(nodes=>nodes.map(n=>n.dataset.unit));
  assert.deepEqual(await keys(),["architecture","assessment","history"]);
  await page.locator("#pathGoal").selectOption("privacy");
  assert.deepEqual(await keys(),["architecture","privacy"]);
  await page.locator("#languagesMenu summary").click();
  await page.locator("#languageSettings [data-ownit-interface]").selectOption("zh-CN");
  await page.locator("#languagesMenu summary").click();
  await page.getByRole("heading",{name:"学习 OwnIt 完整项目"}).waitFor();
  await page.locator("#briefVisit").check();
  await page.locator(".focus-panel").getByRole("button",{name:/本次只学/}).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=320));
  await page.locator("#pathGoal").selectOption("provider");
  await page.locator("[data-unit=provider] [data-open]").click();
  await page.getByRole("link",{name:"返回项目路径"}).waitFor();
  await page.reload();
  await page.getByRole("link",{name:"返回项目路径"}).click();
  assert.equal(await page.locator("#pathGoal").inputValue(),"provider");
  await page.locator("[data-unit=provider] a.secondary").click();
  await page.locator("#askTutor").click();
  await page.locator("#tutorQuestion").fill(request);
  await page.locator("#sendHelp").click();
  const preview=page.locator("dialog:has([data-allow])");
  await preview.waitFor();
  const envelope=JSON.parse(await preview.locator("pre").textContent());
  const guards=remainingChecks({},chapter.artifact.source,request);
  assert.ok(guards.some(g=>g.quote.includes("message?.content")));
  assert.deepEqual(envelope,{remainingChecks:guards,artifact:chapter.artifact.source,goal:chapter.artifact.goal,concept:chapter.map.concepts[0].title,
    anchor:chapter.artifact.source.split("\n")[chapter.map.concepts[0].sourceLine-1],request,prerequisites:[],discussion:[]});
  assert.equal(receipt.calls,0);
  if(live || replay){
    approved=envelope;
    await preview.locator("[data-allow]").click();
    await page.waitForFunction(()=>document.querySelector(".tutor .worked") || document.querySelector("#error"),null,{timeout:115000});
    receipt.error=await page.locator("#error").allTextContents();
    receipt.boundaryVisible=await page.locator(".tutor .block pre").count()===1;
    receipt.accepted=await page.locator(".tutor .worked").count()===1;
    if(live)writeFileSync(output,JSON.stringify(receipt,null,2));
    assert.ok(receipt.accepted && receipt.boundaryVisible,receipt.error.join(" "));
  } else {
    await preview.locator("[data-cancel]").click();
    await page.locator("#error").waitFor();
    assert.equal(await page.locator("#tutorQuestion").inputValue(),request);
    await page.goto(root+"/?import=1");
    const longFile=Array.from({length:1200},(_,i)=>"PUBLIC-LINE-"+(i+1)).join("\n");
    await page.locator("#file").setInputFiles({name:"manual.txt",mimeType:"text/plain",buffer:Buffer.from(longFile)});
    await page.locator("[data-start]").fill("1000");
    await page.locator("[data-end]").fill("1002");
    await page.locator("[data-use]").click();
    await page.waitForFunction(()=>document.querySelector("#filename").value==="manual.txt");
    assert.equal(await page.locator("#source").inputValue(),"PUBLIC-LINE-1000\nPUBLIC-LINE-1001\nPUBLIC-LINE-1002");
    await page.locator("#materialEditor summary").click();
    await page.locator("[data-add]").click();
    await page.locator("#materialEditor input[type=file]").setInputFiles({name:"notes.txt",mimeType:"text/plain",buffer:Buffer.from("LOCAL COMPANION")});
    await page.waitForFunction(()=>document.querySelector("#materialEditor textarea").value==="LOCAL COMPANION");
    await page.locator("#materialEditor [data-include]").uncheck();
    await page.locator("#custom").fill("Trace the selected lines.");
    await page.locator("#analyze").click();
    await preview.waitFor();
    const importFields=JSON.parse(await preview.locator("pre").textContent());
    assert.match(importFields.numberedSource,/PUBLIC-LINE-1000/);
    assert.doesNotMatch(JSON.stringify(importFields),/LOCAL COMPANION|PUBLIC-LINE-999|PUBLIC-LINE-1003/);
    await preview.locator("[data-cancel]").click();
    await page.locator("#error").waitFor();
    await page.goto(root+"/?projects=1");
    await page.locator("#newProject input").fill("My local collection");
    await page.locator("#newProject button").click();
    await page.locator("#addSession option:nth-child(2)").waitFor({state:"attached"});
    await page.locator("#addSession").selectOption({index:1});
    await page.locator("#addUnit").click();
    await page.locator("[data-unit]").waitFor();
    await page.reload();
    assert.equal(await page.locator("[data-unit]").count(),1);
  }
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({calls:receipt.calls,replayed,scope:"history=3, privacy=2, provider=3",accepted:receipt.accepted,tokens:receipt.tokens,ms:receipt.ms}));
} finally {
  await browser?.close();
  server.closeAllConnections();
  server.close();
}
