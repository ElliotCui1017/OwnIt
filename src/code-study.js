import { readFileSync } from "node:fs";

const goal="Maintain OwnIt's study queue and explain when a developer can stop studying a decision.";
const queueIntro="This filter decides which decisions remain in the learning queue. n.i is the selected decision's index. goalEvidence(...).met records whether the current learning target has support. treatmentOf reads the user's chosen priority or its default.";
const priority={title:"Responsibility and the queue",anchor:'["essential", "learn"]',
  question:"A decision has an unmet learning goal and the developer delegated it. Does the queue include it? Explain which test matters.",
  why:"Explain why deferring or delegating a decision changes what the developer sees next."};
const target={title:"Evidence needed to stop",anchor:"!goalEvidence(",
  question:"The developer still owns a decision. What does the filter do when the current goal already has supporting evidence? Trace the condition.",
  why:"Recognize when another explanation would repeat work for the same goal."};
const carry={title:"An unchanged rule in a revision",anchor:'continuity[n.i] === "carry"',
  question:"A revised decision is essential and has no local answer. Under which conditions does the filter keep it out of the queue? What would put it back?",
  why:"Check the scope of earlier evidence before asking someone to learn a decision again."};
const chapters=[
  {key:"queue-v11",version:"V1.1 Final",commit:"7ee0237",file:"public/priority.js",symbol:"recommend",
    name:"OwnIt · first study queue",goal,intro:queueIntro,decisions:[priority,target]},
  {key:"queue-v12",previous:"queue-v11",version:"V1.2",commit:"85e2f1e",file:"public/priority.js",symbol:"recommend",
    name:"OwnIt · study queue after a revision",goal,intro:queueIntro+" continuity contains the comparison result for each current decision.",decisions:[priority,carry]},
  {key:"return-v14",version:"V1.4",commit:"d54ada5",file:"src/returning.js",symbol:"revisitResult",
    name:"OwnIt · what a return check establishes",goal:"Maintain the distinction between dated independent evidence, practice with help and an unavailable evidence pair.",
    intro:"A return check links today's attempt to an earlier answer. ref identifies that answer. read loads its original session. diff describes whether a version comparison still permits reuse.",
    decisions:[{title:"Can these two observations still be paired?",anchor:"if (!eligible || h.dispute)",
      why:"Changing or disputing an earlier observation can alter what the product may claim.",
      question:"The original answer is disputed after a later check succeeded. Trace what the function can report now and why."},
      {title:"What does a delayed check establish?",anchor:"status=visit.gapMs>=dayMs",
      why:"A learner should be able to inspect the exact basis of a claim about later independent use.",
      question:"Which observations must hold before the interval affects the result? Explain how help would change the interpretation."}]}
];

export const codeStudy=new Map(chapters.map(({key,decisions,...chapter})=>{
  const source=readFileSync(new URL("../study/"+key+".txt",import.meta.url),"utf8").replaceAll("\r\n","\n").trimEnd();
  const concepts=decisions.map(({anchor,...item})=>{
    const sourceLine=source.split("\n").findIndex(line=>line.includes(anchor))+1;
    if(!sourceLine) throw Error("Missing OwnIt study source anchor: "+key);
    return {...item,sourceLine,treatment:"essential",importance:"core",target:"explain",impact:item.why,
      effort:"small",effortReason:"Trace one condition against a concrete decision.",requires:[],taskType:"Explain"};
  });
  return [key,{...chapter,key,artifact:{name:chapter.name,goal:chapter.goal,source},map:{summary:chapter.intro,concepts}}];
}));
