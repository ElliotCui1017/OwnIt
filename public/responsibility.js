const stop = new Set("a an is it to in on or of be by as at and the for from with how why which when what where after before that this into can should would may do does i my need want responsible project explain maintain review trace understand check choose decide works work through".split(" "));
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
      // Interface prose often describes rules implemented elsewhere. Keep it searchable
      // for interface responsibilities without treating displayed sentences as executable decisions.
      const implementation=body.split("\n").filter(line=>!/<\/?[a-z][\w-]*(?:\s|>)/i.test(line)).join("\n");
      if(body.trim() && body.length<16000)list.push({file,symbol,start:at+1,end:last+1,partial:at>start||last<end,
        rule:/\b(?:if|switch|except|catch|return|unless)\b|=>.*(?:[?]|&&|\|\|)/.test(body),nameWords:new Set(tokens(symbol)),pathWords,words:new Set(tokens(body)),implementation:implementation===body?null:new Set(tokens(implementation)),prose});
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

function rankDecisions(records,goal){
  const direct=new Set(tokens(goal));
  const related=new Set(families.filter(([pattern])=>pattern.test(goal)).flatMap(([,words])=>tokens(words)));
  const all=records.filter(f=>f.path!=="package.json").flatMap(f=>sections(f).list);
  const weights=new Map();
  for(const word of new Set([...direct,...related])){
    const frequency=all.reduce((n,r)=>n+Number(r.words.has(word)||r.nameWords.has(word)||r.pathWords.has(word)),0);
    weights.set(word,(direct.has(word)?1:0.42)*(1+Math.min(4,Math.log((all.length+1)/(frequency+1)))));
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
    let sum=0;
    for(const [w,weight] of weights){
      sum+=weight*((r.nameWords.has(w)?3:0)+(r.pathWords.has(w)?3:0)+(bodyWords.has(w)?1:r.words.has(w)?0.2:0));
    }
    const secondary=/(?:^|\/)(?:docs?|tests?|scripts|experiments|demo|study|fixtures)(?:\/|$)|replay|messages-zh/i.test(r.file.path);
    return (sum+fileSupport.get(r.file))*(r.prose||r.rule?1:0.55)*(secondary?0.46:1)*(r.prose?0.65:1);
  }
  return all.map(r=>({r,score:score(r)})).sort((a,b)=>b.score-a.score || a.r.file.path.localeCompare(b.r.file.path,"en") || a.r.start-b.r.start);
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

export function buildUnits(records,clauses,{chinese=false}={},excerpt) {
  const units=[],index=new Map(records.map(f=>[f.path,f]));
  for(const responsibility of clauses){
    const ranking=rankDecisions(records,responsibility),choices=[];
    for(const {r,score} of ranking){
      if(choices.length>=5)break;
      if(!score && choices.length && !choices[0].weak)break;
      if(choices.some(c=>c.primary===r.file.path && c.symbol===r.symbol))continue;
      const part=selectedPart(r,excerpt,responsibility);
      if(!part || part.text.length>3400)continue;
      const partial=r.partial || r.start!==part.start || r.end!==part.end;
      const parts=[part],uses=[];
      const behavior=part.text.split("\n").filter(line=>!/^\s*(?:import|from)\b/.test(line))
        .join("\n").replace(/\b(?:throw\s+new|instanceof)\s+[\w$]+/g,"");
      const used=new Set(behavior.match(/[\w$]+/g));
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
      const prefix=chinese?(adapt?"改变条件并预测 ":"独立解释 "):(adapt?"Predict a changed outcome in ":"Explain the decision in ");
      const goal=(prefix+focus+" · "+responsibility).slice(0,240);
      const inputs=sections(r.file).lines[r.start-1]?.match(/^[^(]*\(([^()]{1,100})\)/)?.[1];
      const needs=uses.length?uses.map(u=>u.split(" → ")[0]).join(", "):inputs;
      const foundation=needs?(chinese?"先确认这些输入或名称在此处提供什么：":"Identify what these inputs or names supply here: ")+needs:"";
      choices.push({foundation,primary:r.file.path,symbol:r.symbol,purpose:"decision",title:(focus+" · "+r.file.path).slice(0,100),
        goal,responsibility,depth:adapt?"adapt":"explain",parts,uses,partial,weak:score===0,
        missing:r.file.missing});
    }
    if(choices.length)units.push({...choices[0],parts:[...choices[0].parts],choices,key:"unit-"+(units.length+1),requires:[]});
  }
  return units;
}
