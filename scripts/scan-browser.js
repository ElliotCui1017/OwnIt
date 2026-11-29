import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { buildServer } from "../src/server.js";

const directory=mkdtempSync(join(process.env.RUNNER_TEMP ?? tmpdir(),"ownit-scan-")),project=join(directory,"desk");
const files={
  "README.md":"# Service desk\nThe desk reads a policy before opening.",
  "main.js":"import { access } from './policy/access.js';\nexport function open(n){return access(n);}",
  "policy/access.js":"import { limit } from './limit.js';\nimport './missing.js';\nexport function access(n){return n >= limit;}",
  "policy/limit.js":"export const limit = 3;",
  "archive/limit.js":"export const legacy = 'UNRELATED_MARKER';",
  ".env":"NEVER_READ_ENV_MARKER", "node_modules/example/index.js":"THIRD_PARTY_MARKER"
};
for(const [p,text] of Object.entries(files)){
  const file=join(project,p);mkdirSync(join(file,".."),{recursive:true});writeFileSync(file,text);
}
const dispatched=[],lookups=[];
const server=buildServer({ask:async (_prompt,data,schema)=>{
  if(schema.properties.phrases){lookups.push(data);return {phrases:["access policy","limit"]};}
  dispatched.push(data);
  if(schema.properties.status)return {status:"sufficient",finding:"The selected limit and comparison determine this local decision.",needed:""};
  if(schema.properties.concepts){
    const lines=data.numberedSource.split("\n");
    const sourceLine=lines.findIndex(l=>l.includes("return n >= limit"))+1;
    assert.ok(sourceLine);
    return {concepts:[{title:"Access at the limit",sourceLine,importance:"core",why:"Explain the threshold.",requires:[],target:"explain",treatment:"essential",impact:"Determine when the desk opens.",effort:"small",effortReason:"Trace a comparison.",basis:{rules:[{line:sourceLine,quote:"n >= limit"}],facts:[],interpretation:"Compare with the imported limit.",method:"decide"}}]};
  }
  throw Error("Unexpected fixture request");
}});
server.listen(0,"127.0.0.1");await once(server,"listening");
const root="http://127.0.0.1:"+server.address().port;
let browser;
try {
  browser=await chromium.launch({channel:"chrome",headless:!process.argv.includes("--desktop")});
  const page=await browser.newPage({viewport:{width:360,height:850}}),errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  async function chooseFolder() {
    const chooser=page.waitForEvent("filechooser");
    await page.locator("#pickFolder").click();
    await (await chooser).setFiles(project);
  }
  const get=async p=>(await fetch(root+p)).json();
  const unknown="我想知道这个柜台什么时候能开门";
  await page.goto(root);
  await page.locator("#startQuestion").fill(unknown);
  await page.locator("#startFolder").click();
  assert.equal(await page.locator("#scanGoal").inputValue(),unknown);
  assert.ok(!decodeURIComponent(page.url()).includes(unknown));
  await page.reload();
  assert.equal(await page.locator("#scanGoal").inputValue(),unknown);
  await chooseFolder();
  await page.waitForFunction(()=>!document.querySelector("#suggest").disabled);

  await page.locator("#suggest").click();
  assert.ok(await page.locator("#confirmPlan").isDisabled());
  const hintPreview=page.locator("dialog:has([data-allow])");
  await page.locator("[data-hints]").click();await hintPreview.waitFor();
  assert.deepEqual(JSON.parse(await hintPreview.locator("pre").textContent()),{goal:unknown});
  await hintPreview.locator("[data-cancel]").click();await page.locator("#error").waitFor();
  assert.equal(lookups.length,0);
  await page.locator("[data-hints]").click();await hintPreview.locator("[data-allow]").click();
  await page.waitForFunction(()=>document.querySelector("[data-clue]")?.value.includes("access"));
  assert.ok(await page.locator("#confirmPlan").isDisabled());
  await page.locator("[data-search]").click();
  assert.ok(await page.locator("#confirmPlan").isEnabled());
  assert.match(await page.locator("[data-part]").first().textContent(),/policy\/access\.js/);
  assert.equal(await page.locator("[data-goal]").inputValue(),unknown);
  assert.deepEqual(lookups,[{goal:unknown}]);
  await page.locator("[data-restore-proposal]").click();
  assert.ok(await page.locator("#confirmPlan").isDisabled());
  await page.locator("#scanGoal").fill("Explain access policy");
  await page.locator("#suggest").click();
  await page.locator("#scanGoal").fill("A different responsibility");
  assert.equal(await page.locator("#confirmPlan").isVisible(),false);
  await page.locator("#scanGoal").fill("Explain access policy");
  assert.equal(await page.locator("#confirmPlan").isVisible(),true);
  const units=page.locator("[data-proposal]");
  assert.equal(await units.count(),1);
  assert.equal(await units.last().locator("[data-req]:checked").count(),0);
  assert.equal(await units.last().locator("[data-part]").count(),2);
  await units.locator("[data-compare] summary").first().click();
  assert.match(await units.locator("[data-compare]").innerText(),/return n >= limit/);
  await units.locator("[data-use='1']").click();
  assert.equal(await units.locator("[data-choice]").inputValue(),"1");
  await units.locator("[data-choice]").selectOption("0");
  await units.last().locator("[data-add-decision]").click();
  assert.equal(await units.count(),2);
  await units.last().locator("[data-settings] summary").click();
  await units.last().locator("[data-req]").check();
  await units.last().locator("[data-remove-unit]").click();
  assert.equal(await units.count(),1);
  assert.match(await units.last().textContent(),/missing\.js/);
  await units.last().locator("[data-settings] summary").click();
  await units.last().locator("[data-title]").fill("My access decision");
  await page.locator("#confirmPlan").click();
  await page.locator("[data-unit]").first().waitFor();
  const pathUrl=page.url(),id=new URL(pathUrl).searchParams.get("project"),route="/api/projects/"+id;
  assert.equal((await get("/api/workspace")).sessions.length,0);
  assert.equal(dispatched.length,0);
  await page.goto(root);
  await page.locator(".saved-project a.primary").click();
  assert.equal(new URL(page.url()).searchParams.get("project"),id);
  const selected=page.locator("[data-unit]").last();
  const dialog=page.locator("dialog:has([data-allow])");
  await selected.locator("[data-map]").click();
  await dialog.waitFor();
  const preview=JSON.parse(await dialog.locator("pre").textContent());
  assert.match(preview.numberedSource,/policy\/access\.js/);
  assert.match(preview.numberedSource,/policy\/limit\.js/);
  assert.doesNotMatch(JSON.stringify(preview),/UNRELATED_MARKER|NEVER_READ_ENV|THIRD_PARTY|# Service desk/);
  await dialog.locator("[data-cancel]").click();await page.locator("#error").waitFor();
  assert.equal(dispatched.length,0);
  await selected.locator("[data-map]").click();await dialog.waitFor();
  await dialog.locator("[data-scope]").check();await dialog.locator("[data-allow]").click();
  await page.getByRole("link",{name:"Back to project path"}).waitFor();
  assert.equal(dispatched.length,2);assert.deepEqual(dispatched[0],preview);
  const session=(await get(route)).units.at(-1).session;
  assert.ok(session);assert.equal((await get("/api/workspace")).sessions.length,1);
  await page.getByRole("link",{name:"Pause this visit"}).click();
  await page.locator("main a.primary").click();
  await page.getByRole("link",{name:"Back to project path"}).click();
  await page.getByRole("link",{name:"Check project files again"}).click();
  writeFileSync(join(project,"policy/access.js"),files["policy/access.js"].replace(">=",">"));
  await chooseFolder();
  await page.locator("#saveScan").click();
  await page.getByRole("button",{name:"Map the revised excerpts"}).waitFor();
  const observed=(await get(route)).units;
  assert.equal(observed.at(-1).session,session);
  assert.equal(observed.filter(u=>u.sourceReview).length,1);
  await page.locator("[data-unit]").last().getByRole("link",{name:"Edit unit material"}).click();
  await chooseFolder();
  await page.locator("[data-proposal]").waitFor();
  assert.ok(await page.locator("[data-goal]").isEditable()===false);
  await page.locator("#confirmPlan").click();
  await page.locator("[data-unit]").last().waitFor();
  await page.locator("#languagesMenu summary").click();
  await page.locator("#languageSettings [data-ownit-interface]").selectOption("zh-CN");
  await page.locator("#languagesMenu summary").click();
  await page.getByRole("link",{name:"重新核对项目文件"}).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=360));
  await page.goto(root+"/?scan=ownit");
  await page.locator("#role").selectOption("history");
  await page.waitForFunction(()=>document.querySelector("[data-goal]")?.value.includes("earlier explanation"));
  assert.equal(await page.locator("[data-part]").count(),2);
  await page.locator("#confirmPlan").click();await page.locator("[data-unit=history]").waitFor();
  assert.equal(dispatched.length,2);
  assert.deepEqual(errors,[]);
  console.log("PASS · folder to one responsibility; optional decisions and user-selected prerequisites; scoped mapping and cancellation; changed source retained original session; bilingual rescan.");
} finally {
  await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));rmSync(directory,{recursive:true,force:true});
}
