import assert from "node:assert/strict";
import {once} from "node:events";
import {resolve} from "node:path";
import {chromium} from "playwright-core";
import {buildServer} from "../src/server.js";

// Both arguments are user-selected public source folders. No uploaded program runs.
const [ownit,library,extra]=process.argv.slice(2);
if(!ownit || !library)throw Error("Supply an extracted public OwnIt V1.10.0 checkout and a CPython wsgiref source folder.");
const server=buildServer({ask:()=>assert.fail("Planning must stay local")});
server.listen(0,"127.0.0.1");await once(server,"listening");
const root="http://127.0.0.1:"+server.address().port;
let browser;
try{
  browser=await chromium.launch({channel:"chrome"});
  const page=await browser.newPage(),results=[];
  for(const [source,folder,goals] of [
    ["OwnIt / 098e6ed",ownit,[["Review sharing consent","src/sharing.js"],["Maintain revision evidence","src/continuity.js"]]],
    ["CPython wsgiref",library,[["Check response headers","headers.py"],["Validate a WSGI application","validate.py"]]],
    ...(extra?[["CPython xmlrpc",extra,[["Maintain client transport","client.py"],["Explain server dispatch","server.py"]]]]:[])
  ]){
    for(const [goal,expected] of goals){
      await page.goto(root+"/?scan=1");
      await page.locator("#folder").setInputFiles(resolve(folder));
      await page.waitForFunction(()=>!document.querySelector("#suggest").disabled);
      const inventory=await page.locator("#scanStatus").textContent();
      await page.locator("#scanGoal").fill(goal);
      await page.locator("#suggest").click();
      await page.locator("#confirmPlan").click();
      await page.locator("[data-unit]").first().waitFor();
      const id=new URL(page.url()).searchParams.get("project");
      const {units}=await (await fetch(root+"/api/projects/"+id)).json();
      assert.ok(units.length>=1 && units.length<=12);
      const primaryMatch=units[0].recipe.parts[0].path===expected;
      assert.ok(units.every(u=>!u.session && !u.decisions.length));
      results.push({source,goal,expected,primaryMatch,inventory,units:units.map(u=>({key:u.key,requires:u.requires,
        parts:u.recipe.parts.map(({path,start,end,hash,text})=>({path,start,end,hash,characters:text.length}))}))});
    }
  }
  assert.equal((await (await fetch(root+"/api/workspace")).json()).sessions.length,0);
  console.log(JSON.stringify({calls:0,sessions:0,routes:results},null,2));
  assert.ok(results.every(r=>r.primaryMatch),"A primary source changed; inspect the measured paths.");
}finally{await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
