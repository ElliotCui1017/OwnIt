import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { buildServer } from "../src/server.js";
import { cases,goal } from "../experiments/transfer13/cases.js";

const run=JSON.parse(readFileSync(new URL("../experiments/transfer13/observations.json",import.meta.url)));
let queue=[];
const server=buildServer({offlineReplay:true,ask:async()=>{
  assert.ok(queue.length,"Unexpected provider dispatch during replay");
  return queue.shift().response;
}});
server.listen(0,"127.0.0.1"); await once(server,"listening");
const root="http://127.0.0.1:"+server.address().port;
let browser;
try {
  browser=await chromium.launch({channel:"chrome"});
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const ids={},errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  const click=async selector=>{
    const pending=page.waitForResponse(r=>r.request().method()==="POST");
    await page.locator(selector).click();
    const response=await pending, data=await response.json();
    assert.ok(response.ok(),data.error);
    return data;
  };
  for(const event of run.stages){
    if(event.stage==="compare-v3" && run.stages.some(s=>s.stage==="recompare-v3")) continue;
    const [op,id]=event.stage.split("-");
    queue=[...event.calls];
    if(op==="map"){
      await page.goto(root+"/?import=1");
      await page.locator("#filename").fill(cases[id][0]);
      await page.locator("#source").fill(cases[id][1]);
      await page.locator("#custom").fill(goal);
      ids[id]=(await click("#analyze")).id;
    }else{
      await page.goto(root+"/?session="+ids[id]+"&concept=0");
      if(op==="answer"){
        await page.locator("#answer").fill(event.answer);
        const s=await click("#judge");
        const answer=s.concepts[0].history.at(-1);
        assert.equal(answer.signal,"reasoned");
        if(id!=="kit")assert.equal(answer.crossApplication,true);
        assert.equal(answer.coached,false);
      }else{
        await page.locator("#continuity").click();
        if(op==="compare" || op==="recompare"){
          await page.locator("#earlier").selectOption(ids[id==="v3"?"v2":"kit"]);
          await page.locator("#relationship").selectOption(["v2","v3"].includes(id)?"version":"artifact");
          const diff=await click("#compare");
          assert.equal(diff.decisions[0].action,({stage:"verify",curfew:"partial",counter:"recheck",v2:"carry",v3:"carry"})[id]);
          if(id==="v3"){
            assert.deepEqual(diff.decisions[0].origin.path,[ids.kit,ids.v2,ids.v3]);
            assert.equal(diff.decisions[0].oldAnswer,undefined);
          }
        }else{
          const action=op==="fresh"?"apply":"construct";
          const s=await click("[data-"+action+"='0']");
          const task=s.concepts[0].nextTask;
          assert.equal(task.context,event.task.context);
          await page.locator("#answer").fill("unsent reasoning");
          await page.reload();assert.equal(await page.locator("#answer").inputValue(),"unsent reasoning");
          await page.locator("#continuity").click();
          const resumed=await click("[data-"+action+"='0']");
          assert.equal(resumed.concepts[0].nextTask.key,task.key);
        }
      }
    }
    assert.equal(queue.length,0,event.stage);
  }
  const original=(await (await page.request.get(root+"/api/sessions/"+ids.kit)).json());
  const dispute=async(revision,restore)=>page.request.post(root+"/api/sessions/"+ids.kit,{
    headers:{Origin:root},data:{action:"dispute",revision,index:0,attempt:0,reason:"Check original scope",restore}
  });
  const setAside=await dispute(original.revision,false);assert.equal(setAside.status(),200);
  const readChain=async()=>(await (await page.request.get(root+"/api/continuity/"+ids.v3)).json()).decisions[0];
  assert.equal((await readChain()).origin,undefined);
  await dispute((await setAside.json()).revision,true);
  assert.equal((await readChain()).origin.id,ids.kit);
  await page.goto(root+"/?transfer=1");
  await page.getByRole("heading",{name:"From field kits to rehearsal time"}).waitFor();
  await page.getByText("Read the scripted answer and review").first().click();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
  console.log("PASS · V1.3 recorded imports, two independent applications, refusal of false reuse, cached drafts, three-version origin and mobile demo");
}finally{await browser?.close();server.close();}
