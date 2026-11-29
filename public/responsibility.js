import {roles,selectedLines} from "./source-guides.js";
import {chineseMessages} from "./messages-zh.js";

const stop = new Set("a an is it to in on or of be by as at and the for from with how why which when what where after before that this into can should would may do does i my need want responsible project explain maintain review trace understand check choose decide works work through whether happens something will there these then could get me we our".split(" "));
const families = [
  [/consent|privacy|shar(?:e|ing)|leave the device|send.*outside|授权|外发|隐私|共享/i, "consent privacy sharing authorize grant permission"],
  [/evidence|assess|independen|证据|评估|独立/i, "evidence assess review independent"],
  [/transfer|迁移/i, "transfer adapt"],
  [/revis|history|version|版本|历史|修订/i, "revision version continuity compare history"],
  [/adapter|provider|模型|适配器/i, "adapter provider response"],
  [/入口|架构|运行/i, "entry main start server"],
  [/标头|响应头|请求头/i, "header"],
  [/校验|验证/i, "validate check"],
  [/排程|调度/i, "schedule queue"],
  [/语言|双语/i, "language bilingual interface"],
];
function tokens(text) {
  const normalized=text.replace(/([a-z\d])([A-Z])/g,"$1 $2").toLowerCase();
  return (normalized.match(/[a-z\d]+|\p{Script=Han}+/gu)??[]).flatMap(word=>{
    if (/\p{Script=Han}/u.test(word) && word.length>2)
      return Array.from({length:word.length-1},(_,i)=>word.slice(i,i+2));
    if(stop.has(word) || word.length<2)return [];
    return [word.length>4?word.replace(/ies$/,"y").replace(/(?<!s)s$/,""):word];
  });
}
// Index adjacent words as well as individual terms: punctuation and identifier
// casing can differ between a user phrase and the literal that a rule changes.
function pairs(words) {
  return words.slice(1).map((word,i)=>words[i]+" "+word);
}
const glossaries=new WeakMap();
function localGlosses(records,goal) {
  if(!/\p{Script=Han}/u.test(goal))return [];
  const matches=new Set();
  for(const file of records){
    if(!/\.(md|rst|txt)$/i.test(file.path))continue;
    if(!glossaries.has(file)){
      const pairs=[];
      for(const m of file.text.matchAll(/([\p{Script=Han}]{2,20})\s*[(（]([A-Za-z][\w -]{0,50})[)）]|([A-Za-z][\w -]{0,50})\s*[(（]([\p{Script=Han}]{2,20})[)）]/gu))
        pairs.push([m[1]??m[4],m[2]??m[3]]);
      glossaries.set(file,pairs);
    }
    for(const [term,translation] of glossaries.get(file))if(goal.includes(term))matches.add(translation.trim());
  }
  return [...matches].slice(0,12);
}
function scopeFacets(goal) {
  const route=goal.match(/\bfrom\s+(.+?)\s+(?:to|through)\s+(.+)/iu) ??
    goal.match(/从(.+?)(?:一直)?到(.+)/u);
  if(route)return route.slice(1).map(s=>s.trim());
  const both=goal.match(/(?:\bboth\s+|\b(?:choose|understand|compare|explain)\s+(?:the\s+)?)([\w-]+)\s+and\s+([\w-]+)\s+([\w-]+)\b/iu);
  return both?[both[1]+" "+both[3],both[2]+" "+both[3]]:[];
}
function matchingGuide(index,goal,excerpt,chinese) {
  const query=new Set(tokens(goal)), ranked=[];
  for(const role of Object.values(roles)){
    if(!role.ranges.every(([path])=>index.has(path)))continue;
    const bilingual=s=>s+" "+(chineseMessages[s]??"");
    const title=new Set(tokens(bilingual(role.title)));
    const terms=new Set(tokens([role.goal,role.foundation].map(bilingual).join(" ")));
    const hits=[...query].filter(w=>terms.has(w)||title.has(w));
    if(hits.length<2 || !hits.some(w=>title.has(w)))continue;
    const parts=role.ranges.map(([path,a,b])=>selectedLines(index.get(path),a,b,excerpt));
    if(parts.some(p=>!p))continue;
    const score=hits.reduce((n,w)=>n+(title.has(w)?2:1),0);
    ranked.push({role,parts,score});
  }
  ranked.sort((a,b)=>b.score-a.score);
  if(!ranked.length || ranked[0].score===ranked[1]?.score)return null;
  const {role,parts}=ranked[0],localize=s=>chinese?(chineseMessages[s]??s):s;
  return {guide:true,title:localize(role.title),symbol:localize(role.title),foundation:localize(role.foundation),
    goal,responsibility:goal,primary:parts[0].path,parts,uses:[],purpose:"decision",weak:false,partial:false};
}
function declaration(line) {
  const code=line.trimStart();
  const m=code.match(/^(?:(?:export|default|async|public|private|static)\s+)*(?:(?:function\s*\*?|def|class|fn|func|const|let|var)\s+)([\w$]+)/);
  // Local assignments inside functions are evidence, not separate study units.
  if(m && (!/^\s/.test(line) || !/^(?:const|let|var) /.test(code)))return m[1];
  const method=code.match(/^(?:async\s+)?([\w$]+)\s*\([^;]*\)\s*\{/);
  if(method && !/^(?:if|for|while|switch|catch|function|with)$/.test(method[1]))return method[1];
  return null;
}
const cache=new WeakMap();
function sections(file) {
  if(cache.has(file))return cache.get(file);
  const lines=file.text.split("\n"), list=[];
  const prose=/\.(?:md|rst|txt)$/i.test(file.path), py=/\.py$/i.test(file.path);
  const pathWords=new Set(tokens(file.path.split("/").at(-1).replace(/\.[^.]+$/,"")));
  function add(symbol,start,end){
    while(end>start && !lines[end].trim())end--;
    // Partition very long scopes; material never silently grows to a whole file.
    for(let at=start;at<=end;at+=36){
      const last=end-at<55?end:at+39;
      const body=lines.slice(at,last+1).join("\n");
      if(!body.trim() || body.length>=16000){if(last===end)break;continue;}
      // Interface prose often describes rules implemented elsewhere. Keep it searchable
      // for interface responsibilities without treating displayed sentences as executable decisions.
      const implementation=body.split("\n").filter(line=>!/<\/?[a-z][\w-]*(?:\s|>)/i.test(line)).join("\n");
      const termLines=body.split("\n").map(line=>tokens(line));
      // A test or a caller can repeat every term. Consequences are a separate
      // retrieval signal: a value written, returned, or prescribed by a rule.
      const effects=new Set(), branches=new Set(), adjacent=new Set();
      body.split("\n").forEach((line,i)=>{
        const words=termLines[i];
        for(const phrase of pairs(words))adjacent.add(phrase);
        const target=line.match(/^\s*([^#/"'\s][^=;\n]{0,110}?)\s*=(?!=|>)/)?.[1];
        if(target && /[[.]/.test(target))for(const w of tokens(target))effects.add(w);
        if(/\b(?:if|unless|except|otherwise|only when|provided that|must|shall|eligible)\b|仅当|必须|否则/i.test(line))
          for(const w of words)branches.add(w);
      });
      list.push({file,symbol,start:at+1,end:last+1,partial:at>start||last<end,
        rule:/\b(?:if|switch|except|catch|return|unless)\b|=>.*(?:[?]|&&|\|\|)/.test(body),nameWords:new Set(tokens(symbol)),pathWords,words:new Set(termLines.flat()),implementation:implementation===body?null:new Set(tokens(implementation)),prose,effects,branches,adjacent});
      if(last===end)break;
    }
  }
  const declarations=[],open=[];
  for(let i=0;i<lines.length;i++){
    const line=lines[i],trimmed=line.trimStart();
    if(!trimmed)continue;
    const indent=line.length-trimmed.length;
    const symbol=prose?line.match(/^#{1,4}\s+(.+)/)?.[1]:declaration(line);
    const closing=!py && !prose && /^[}\]]/.test(trimmed);
    if(prose ? symbol : py || symbol || closing || /^(?:export |async |function |const |let |class )/.test(trimmed)){
      while(open.length && (prose || open.at(-1).indent>=indent))
        open.pop().end=closing?i:i-1;
    }
    if(symbol){
      const scope={symbol,start:i,end:lines.length-1,indent};
      declarations.push(scope);open.push(scope);
    }
  }
  for(const {symbol,start,end} of declarations)add(symbol,start,end);
  if(!declarations.length)add(file.path.split("/").at(-1),0,lines.length-1);
  const result={lines,list};
  cache.set(file,result);return result;
}

function rankDecisions(records,goal,hints=""){
  const direct=new Set(tokens(goal));
  const related=new Set(families.filter(([pattern])=>pattern.test(goal)).flatMap(([,words])=>tokens(words)));
  const expansion=new Set(tokens(hints));
  const phrases=new Set([...pairs(tokens(goal)),...pairs(tokens(hints))]);
  const all=records.filter(f=>f.path!=="package.json").flatMap(f=>sections(f).list);
  const weights=new Map();
  for(const word of new Set([...direct,...related,...expansion])){
    const frequency=all.reduce((n,r)=>n+Number(r.words.has(word)||r.nameWords.has(word)||r.pathWords.has(word)),0);
    weights.set(word,(direct.has(word)?1:expansion.has(word)?0.85:0.42)*(1+Math.min(4,Math.log((all.length+1)/(frequency+1)))));
  }
  // File names and direct imports of the declared startup module remain independent
  // evidence when an implementation and several clients share the same vocabulary.
  const entry=records.find(f=>f.role==="Declared entry");
  const fileSupport=new Map();
  for(const file of records){
    const filename=tokens(file.path.split("/").at(-1).replace(/\.[^.]+$/,""));
    const named=filename.reduce((sum,w)=>sum+(weights.get(w)??0),0);
    const exact=filename.length===1 && named>0;
    const entryRef=entry?.refs.includes(file.path);
    fileSupport.set(file,named*((exact?1.7:0.3)+(entryRef?2.8:0)));
  }
  const interfaceGoal=/\b(?:interface|ui|form|button|screen|render|display|label text)\b|界面|按钮|表单|展示/iu.test(goal);
  function score(r){
    const bodyWords=!interfaceGoal && !r.prose && r.implementation ? r.implementation : r.words;
    let sum=0,passage=0;
    for(const [w,weight] of weights){
      sum+=weight*((r.nameWords.has(w)?3:0)+(r.pathWords.has(w)?3:0)+(bodyWords.has(w)?1:r.words.has(w)?0.2:0));
      if(bodyWords.has(w))passage+=weight*(1+(r.effects.has(w)?2:0)+(r.branches.has(w)?0.35:0));
    }
    const secondary=/(?:^|\/)(?:docs?|tests?|scripts|experiments|demo|study|fixtures)(?:\/|$)|replay|messages-zh/i.test(r.file.path);
    for(const phrase of phrases)if(r.adjacent.has(phrase))passage+=3;
    const factor=(r.prose||r.rule?1:0.62)*(secondary?0.46:1);
    const lexical=(sum+fileSupport.get(r.file))*factor*(r.prose?0.75:1);
    const evidence=passage*factor*(r.prose && r.branches.size?1.5:1)/Math.sqrt(1+r.words.size/75);
    return {r,score:lexical+evidence,lexical,evidence};
  }
  const ranked=all.map(score).sort((a,b)=>b.score-a.score || a.r.file.path.localeCompare(b.r.file.path,"en") || a.r.start-b.r.start);
  // Reserve places for passages with local evidence even if file popularity
  // dominates the lexical pool. The full inventory participates in each lane.
  const passages=ranked.filter(c=>c.evidence>0).sort((a,b)=>b.evidence-a.evidence);
  const distinct=(rows,n)=>{
    const out=[],keys=new Set();
    for(const row of rows){
      const key=row.r.file.path+"\n"+row.r.symbol;
      if(keys.has(key))continue;
      keys.add(key);out.push(row);if(out.length===n)break;
    }
    return out;
  };
  return [...new Set([...distinct(ranked,2),...distinct(passages,2),...distinct(ranked,12),...distinct(passages,12),...ranked])];
}

function selectedPart(r,excerpt,goal) {
  const {lines}=sections(r.file);
  let a=r.start,b=r.end;
  if(lines.slice(a-1,b).join("\n").length>3400){
    const words=new Set(tokens(goal));
    const hits=line=>tokens(line).filter(w=>words.has(w)).length;
    let best=a;
    for(let j=a+1;j<=b;j++)if(hits(lines[j-1])>hits(lines[best-1]))best=j;
    a=b=best;
    while(a>r.start && best-a<8 && lines.slice(a-2,b).join("\n").length<=3400)a--;
    while(b<r.end && lines.slice(a-1,b+1).join("\n").length<=3400)b++;
  }
  return excerpt(r.file,a,b);
}

export function buildUnits(records,clauses,{chinese=false,hints=[],clue=""}={},excerpt) {
  const units=[],index=new Map(records.map(f=>[f.path,f]));
  for(const responsibility of clauses){
    const facets=scopeFacets(responsibility);
    const glossary=localGlosses(records,responsibility);
    const search=hints.concat(clue,glossary).join(" ");
    const ranking=rankDecisions(records,responsibility,search),choices=[];
    const facetLists=facets.map(f=>rankDecisions(records,f,search));
    const merged=[...new Set([...ranking.slice(0,4),...facetLists.flatMap(rows=>rows.slice(0,3)),...ranking])];
    for(const {r,score} of merged){
      if(choices.length>=24)break;
      if(!score && choices.length && !choices[0].weak)break;
      if(choices.some(c=>c.primary===r.file.path && c.symbol===r.symbol && (!r.partial || c.parts[0].start===r.start)))continue;
      const part=selectedPart(r,excerpt,responsibility);
      if(!part || part.text.length>3400)continue;
      const partial=r.partial || r.start!==part.start || r.end!==part.end;
      const parts=[part],uses=[];
      const behavior=part.text.split("\n").filter(line=>!/^\s*(?:import|from)\b/.test(line))
        .join("\n").replace(/\b(?:throw\s+new|instanceof)\s+[\w$]+/g,"");
      const used=new Set(behavior.match(/[\w$]+/g));
      const gaps=(r.file.unresolved??[]).filter(b=>b.names.some(n=>used.has(n.local))).map(b=>b.path);
      for(const binding of r.file.bindings??[]){
        if(parts.length>=3 || parts.some(p=>p.path===binding.path))continue;
        const dep=index.get(binding.path);
        if(!dep)continue;
        const name=binding.names.find(n=>used.has(n.local) && sections(dep).list.some(s=>s.symbol===n.name));
        if(!name)continue;
        const section=sections(dep).list.find(s=>s.symbol===name.name);
        const support=selectedPart(section,excerpt,name.name);
        if(support && parts.reduce((n,p)=>n+p.text.length,0)+support.text.length<=5700){
          parts.push(support);uses.push(name.local+" → "+dep.path);
        }
      }
      const adapt=/\b(?:maintain|change|modify|adapt|repair|debug|predict)\b|维护|改变|修改|预测/iu.test(responsibility);
      const focus=r.symbol.slice(0,72);
      const goal=responsibility;
      const inputs=sections(r.file).lines[r.start-1]?.match(/^[^(]*\(([^()]{1,100})\)/)?.[1];
      const needs=uses.length?uses.map(u=>u.split(" → ")[0]).join(", "):inputs;
      const foundation=needs?(chinese?"先确认这些输入或名称在此处提供什么：":"Identify what these inputs or names supply here: ")+needs:"";
      const words=new Set(tokens(responsibility+" "+search));
      const matches=part.text.split("\n").map((line,i)=>({line:i+part.start,terms:[...new Set(tokens(line).filter(w=>words.has(w)))]}))
        .sort((a,b)=>b.terms.length-a.terms.length);
      choices.push({foundation,primary:r.file.path,symbol:r.symbol,purpose:"decision",title:(focus+" · "+r.file.path).slice(0,100),match:matches[0],
        goal,responsibility,depth:adapt?"adapt":"explain",parts,uses,partial,weak:score===0,
        gaps,missing:r.file.missing});
    }
    const guide=matchingGuide(index,responsibility,excerpt,chinese);
    if(guide)choices.unshift(guide);
    if(!choices.length)continue;
    const first=choices[0],parts=[...first.parts];
    for(const rows of guide?[]:facetLists){
      const best=rows.find(row=>row.score>0);
      const span=best && selectedPart(best.r,excerpt,responsibility);
      if(span && parts.length<4 && !parts.some(p=>p.path===span.path && p.start<=span.end && span.start<=p.end) &&
          parts.reduce((n,p)=>n+p.text.length,span.text.length)<=9600)parts.push(span);
    }
    choices[0]={...first,parts};
    units.push({...choices[0],parts:[...parts],facets,glossary,choices,key:"unit-"+(units.length+1),requires:[]});
  }
  return units;
}
