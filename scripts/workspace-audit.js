import assert from "node:assert/strict";
import { once } from "node:events";
import { chromium } from "playwright-core";
import { buildServer } from "../src/server.js";

// Run on a trusted OwnIt revision. Each language and viewport starts with empty storage.
process.env.AGENTAUS_API_KEY = "";
const results = [];
const browser = await chromium.launch({channel:"chrome"});
try {
  for (const width of [390,1280]) {
    for (const locale of ["en","zh-CN"]) {
      const server = buildServer({ask:async () => { throw Error("Unexpected model request"); }});
      server.listen(0,"127.0.0.1");
      await once(server,"listening");
      const base = "http://127.0.0.1:" + server.address().port;
      const page = await browser.newPage({viewport:{width,height:844}});
      await page.addInitScript(lang => localStorage.setItem("ownit-interface-language",lang),locale);
      const errors = [];
      page.on("pageerror",err => errors.push(err.message));
      try {
        async function measure(stage,route,ready,interact) {
          const start = performance.now();
          await page.goto(base+route);
          if (interact) await interact();
          await page.locator(ready).first().waitFor();
          const readyMs = Math.round(performance.now()-start);
          const metrics = await page.locator("main").evaluate(main => ({
            controls:[...main.querySelectorAll("button,a,textarea,input,select,summary")]
              .filter(el=>el.checkVisibility() && el.getClientRects().length).length,
            textChars:main.innerText.length,
            documentHeight:document.documentElement.scrollHeight,
            documentWidth:document.documentElement.scrollWidth
          }));
          assert.ok(metrics.documentWidth <= width, stage+" overflow");
          results.push({width,locale,stage,readyMs,...metrics});
        }
        await measure("home","/","main h1");
        await measure("excerpt","/?import=1","#source");
        await measure("proposal","/?scan=1","#confirmPlan",async()=>{
          await page.locator("#files").setInputFiles({
            name:"access.js",mimeType:"text/plain",
            buffer:Buffer.from("export function access(n) {\n  return n >= 3;\n}\n")
          });
          await page.locator("#scanName").fill("Desk");
          await page.locator("#scanGoal").fill("Explain access");
          await page.locator("#suggest").click();
        });
        await measure("study","/?workshop=1","#askTutor",()=>page.locator("#startWorkshop").click());
        await measure("return","/","main a.primary");
        assert.deepEqual(errors,[]);
      } finally {
        await page.close();
        server.closeAllConnections();
        await new Promise(resolve=>server.close(resolve));
      }
    }
  }
} finally { await browser.close(); }
console.log(JSON.stringify(results,null,2));
