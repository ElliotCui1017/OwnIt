const omitted = /^(?:node_modules|vendor|build|dist|target|out|coverage|__pycache__|venv|env|site-packages|bin|obj|secrets?|credentials?|config|configs|generated|deploy(?:ments?)?|kubernetes|helm|terraform|infrastructure)$/i;
const sensitive = /(?:^|[._-])(?:env|config(?:uration)?|settings|appsettings|credentials?|secrets?|private|passwords?|tokens?|key(?:s|store)?)(?:$|[._-])|^id_(?:rsa|ed25519)|^(?:docker-compose|compose\.ya?ml|package-lock|pnpm-lock|yarn\.lock)|\.min\./i;
const environmentConfig = /^(?:(?:application[-.])?(?:prod(?:uction)?|staging|dev(?:elopment)?|local|test|qa)(?:[-.]values)?|values(?:[-.].+)?|dockerfile)(?:\.(?:ya?ml|json|properties|toml))?$/i;
const readable = /\.(?:[cm]?[jt]sx?|py|md|txt|rst|html?|css|sql|go|rs|java|ya?ml)$/i;
export const credentialText = /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----|\b(?:sk-[\w-]{20,}|gh[pousr]_[A-Za-z0-9]{24,}|AKIA[0-9A-Z]{16})|\b(?:password|api[_-]?key|secret[_-]?key|access[_-]?token)\s*["']?\s*[:=]\s*["']?[A-Za-z0-9_+/=-]{12,}/i;

export function allowedPath(path) {
  if (typeof path !== "string" || path.length>500 || /[\\:\u0000-\u001f]/.test(path)) return false;
  const parts=path.split("/"), name=parts.at(-1);
  return parts.every(p=>p && !p.startsWith(".") && !omitted.test(p) && !sensitive.test(p)) && !environmentConfig.test(name) &&
    (readable.test(name) || name==="package.json") && !/\.d\.ts$/.test(name);
}
export const fileLabel=(p,i)=>p.length<=100?p:(i+1)+" · …"+p.slice(-92);

const subjectGroups = [
  [/consent|privacy|sharing|权限|授权|隐私|外发/iu,"privacy consent sharing authorize scope permission"],
  [/evidence|assess|transfer|证据|评估|迁移|作答/iu,"evidence assessment assess transfer history verify"],
  [/revision|history|版本|修订|历史|撤回/iu,"revision history continuity compare dispute recheck carry changed"],
  [/adapter|provider|模型|适配器/iu,"adapter provider response complete agentaus"],
  [/入口|架构|运行|入口点/iu,"entry main start server architecture"],
  [/header|标头|响应头|请求头/iu,"header headers response"],
  [/validat|校验|验证/iu,"validate validation check"],
  [/scheduling|排程|调度/iu,"schedule scheduling queue"],
];
function terms(goal) {
  const words=(goal.toLowerCase()+" "+subjectGroups.filter(([re])=>re.test(goal)).map(([,s])=>s).join(" ")).match(/[\p{L}\p{N}_-]+/gu) ?? [];
  return [...new Set(words.filter(w=>w.length>2 && !/^(?:the|for|and|how|why|with|this|project|understand|explain|maintain|trace|want|what|when|are|does|work)$/.test(w)))];
}
const base=p=>p.split("/").at(-1);
const doc=p=>/\.(md|rst|txt)$/i.test(p);
function dirJoin(path, request) {
  const stack=path.split("/").slice(0,-1);
  for(const seg of request.split("/")) {
    if(seg===".."){if(!stack.length)return null;stack.pop();}
    else if(seg && seg!==".")stack.push(seg);
  }
  return stack.join("/");
}
function references(f, paths, folder) {
  const found=new Set(), missing=new Set();
  function add(target, label=target) {
    if(!target)return;
    const match=[target,...[".js",".ts",".tsx",".jsx",".mjs",".py","/index.js","/index.ts","/__init__.py"].map(ext=>target+ext)].find(p=>paths.has(p));
    if(match && match!==f.path)found.add(match);
    else if(!match && allowedPath(/\.\w+$/.test(target)?target:target+".js"))missing.add(label);
  }
  if (/\.[cm]?[jt]sx?$/i.test(f.path)) {
    for(const m of f.text.matchAll(/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)["'](\.\.?\/[^"'?#\n]+)["']/g)) add(dirJoin(f.path,m[1]),m[1]);
  } else if (/\.py$/i.test(f.path)) {
    for(const m of f.text.matchAll(/^\s*(?:from\s+([\w.]+)\s+import\s+([\w]+)|import\s+([\w.]+))/gm)){
      const mod=m[1]??m[3], rel=mod.match(/^\.+/)?.[0].length??0;
      if(rel) add(dirJoin(f.path,"../".repeat(rel-1)+(mod.slice(rel).replaceAll(".","/") || m[2])),mod);
      else {
        const segments=mod.split(".");
        if(segments[0]===folder)segments.shift();
        else if(![...paths].some(p=>p.startsWith(segments[0]+"/") || p===segments[0]+".py"))continue;
        if(segments.length)add(segments.join("/"),mod);
      }
    }
  } else if(doc(f.path) || /\.html?$/.test(f.path)){
    for(const m of f.text.matchAll(/(?:\]\(|(?:src|href)=["'])([^ "'()#?:\n]+)(?:#[^ )"']*)?[\)"']/g)){
      if(!m[1].startsWith("/"))add(dirJoin(f.path,m[1]),m[1]);
    }
  }
  return {refs:[...found],missing:[...missing].slice(0,20)};
}

export async function inventory(files, directory=false) {
  const records=[], skipped={excluded:0, large:0, unreadable:0, duplicate:0, limit:0};
  const count=new Map(), items=[];
  let folder="";
  for(const f of files){
    const parts=(directory?f.webkitRelativePath:f.name).split("/");
    if(directory)folder=parts.shift();
    const path=parts.join("/");
    if(!allowedPath(path)){skipped.excluded++;continue;}
    count.set(path,(count.get(path)??0)+1); items.push({path,f});
  }
  let bytes=0, opened=0;
  for(const {path,f} of items.sort((a,b)=>a.path.localeCompare(b.path,"en"))){
    if(count.get(path)>1){skipped.duplicate++;continue;}
    if(f.size>1024*1024){skipped.large++;continue;}
    if(opened>=600 || bytes+f.size>24*1024*1024){skipped.limit++;continue;}
    opened++; bytes+=f.size;
    try {
      const buffer=await f.arrayBuffer();
      const text=new TextDecoder("utf-8",{fatal:true}).decode(buffer).replace(/\r\n?/g,"\n");
      if(!text.trim() || text.includes("\0") || credentialText.test(text)){skipped.excluded++;continue;}
      const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",buffer));
      records.push({path,text,hash:[...digest].map(b=>b.toString(16).padStart(2,"0")).join("")});
    }catch{skipped.unreadable++;}
  }
  const paths=new Set(records.map(f=>f.path));
  for(const f of records)Object.assign(f,references(f,paths,folder));
  const entry=entryPoint(records);
  for(const f of records)f.role=f===entry.file?entry.role:doc(f.path)?"Document":"Source module";
  return {records,skipped,folder};
}

export function excerpt(f,start=1,end) {
  const lines=f.text.split("\n");
  if(!Number.isInteger(start) || start<1 || start>lines.length)return null;
  if(end===undefined){
    end=start;
    while(end<lines.length && end-start<34 && lines.slice(start-1,end+1).join("\n").length<=1900)end++;
  }
  if(!Number.isInteger(end) || end<start || end>lines.length)return null;
  const text=lines.slice(start-1,end).join("\n");
  if(!text.trim() || text.length>12000)return null;
  return {path:f.path,hash:f.hash,start,end,text};
}

function passage(f,words) {
  const lines=f.text.split("\n");
  const scores=[], candidates=[];
  for(let i=0;i<lines.length;i++){
    const line=lines[i].toLowerCase();
    const hits=line.length<=600 ? words.filter(w=>line.includes(w)).length : 0;
    scores.push(hits ? hits*3+Number(/\b(?:if|await|def|class|function)\b/.test(line))*2
      - Number(/^\s*(?:import|from)\b/.test(line))*3 : 0);
    if(hits)candidates.push(i);
  }
  let best=-1,at=0;
  for(const i of candidates){
    const score=scores[i]+scores.slice(Math.max(0,i-8),i+9).reduce((a,b)=>a+b,0);
    if(score>best){best=score;at=i;}
  }
  return excerpt(f,Math.max(1,at-9)) ?? excerpt(f);
}

function entryPoint(pool) {
  const index=new Map(pool.map(f=>[f.path,f])),pkg=index.get("package.json");
  if(pkg)try{
    const json=JSON.parse(pkg.text);
    const start=json.scripts?.start?.match(/(?:^|\s)([\w./-]+\.[cm]?[jt]s)(?:\s|$)/)?.[1];
    const file=index.get((start??json.main??"").replace(/^\.\//,""));
    if(file)return {file,role:"Declared entry"};
  }catch{}
  const file=pool.find(f=>/^(?:main|app|server|index|__main__)\.(?:[cm]?[jt]s|py)$/i.test(base(f.path))) ??
    pool.find(f=>f.refs.length && !doc(f.path)) ?? pool[0];
  return {file,role:"Possible entry"};
}
export function suggest(records, goal) {
  const words=terms(goal), index=new Map(records.map(f=>[f.path,f]));
  const usable=records.filter(f=>f.path!=="package.json" && !/^(?:tests?|experiments|demo|study)\//i.test(f.path));
  const pool=usable.length?usable:records;
  if(!pool.length)return [];
  const readme=pool.find(f=>/^readme\.(md|rst|txt)$/i.test(f.path));
  const entry=entryPoint(records).file;
  const head=readme??entry;
  function score(f){
    const name=base(f.path).toLowerCase(), body=f.text.slice(0,56000).toLowerCase();
    const relevance=words.reduce((sum,w)=>sum+(name.includes(w)?14:0)+(body.includes(w)?1:0),0);
    return relevance + (relevance && entry.refs.includes(f.path) ? 4 : 0)
      - Number(/(?:test|fixture|replay|messages-zh|validation\.md|release\.md)/i.test(f.path))*8;
  }
  const ranked=pool.filter(f=>(f!==head || !doc(head.path)) && score(f)>0).sort((a,b)=>score(b)-score(a)||a.path.localeCompare(b.path,"en"));
  const focus=ranked[0]??(head!==entry?entry:pool.find(f=>f!==head));
  const chosen=[];
  function unit(file, companions, purpose){
    if(!file || (purpose!=="decision" && chosen.some(u=>u.primary===file.path)))return;
    const parts=[...new Set([file,...companions.filter(Boolean)])].map(f=>{
      if(purpose!=="overview")return passage(f,words);
      if(doc(f.path))return excerpt(f);
      const start=f.text.split("\n").findIndex(l=>/\.listen\s*\(|if\s+__name__\s*==|\b(?:func|fn) main\s*\(/.test(l));
      return start>=0?excerpt(f,Math.max(1,start-10)):excerpt(f);
    }).filter(Boolean);
    if(!parts.length || parts[0].path!==file.path)return;
    const key="unit-"+(chosen.length+1);
    const requires=chosen.filter((u,i)=>i===0 || file.refs.includes(u.primary)).map(u=>u.key);
    chosen.push({key,primary:file.path,title:file.path,purpose,goal,requires,parts,missing:file.missing});
  }
  unit(head,head===entry?[]:[entry],"overview");
  if(focus){
    const dependencies=focus.refs.map(p=>index.get(p)).filter(f=>f && f!==head && f!==entry &&
        !focus.text.split("\n").some(l=>/^\s*import\s*\{\s*\w*Error\s*\}/.test(l) && l.includes("/"+base(f.path))))
      .sort((a,b)=>score(b)-score(a));
    if(dependencies.length)unit(dependencies[0],[],"dependency");
    unit(focus,dependencies.length?dependencies.slice(0,1):entry.refs.includes(focus.path)?[entry]:[],"decision");
  }
  return chosen;
}
