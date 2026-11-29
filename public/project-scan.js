import { buildUnits } from "./responsibility.js";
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
  const found=new Set(), missing=new Set(), bindings=[], unresolved=[];
  function add(target, label=target,names=[]) {
    if(!target)return;
    const match=[target,...[".js",".ts",".tsx",".jsx",".mjs",".py","/index.js","/index.ts","/__init__.py"].map(ext=>target+ext)].find(p=>paths.has(p));
    if(match && match!==f.path){found.add(match);if(names.length)bindings.push({path:match,names});}
    else if(!match && allowedPath(/\.\w+$/.test(target)?target:target+".js")){
      missing.add(label);
      if(names.length)unresolved.push({path:label,names});
    }
  }
  if (/\.[cm]?[jt]sx?$/i.test(f.path)) {
    for(const m of f.text.matchAll(/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)["'](\.\.?\/[^"'?#\n]+)["']/g)) add(dirJoin(f.path,m[1]),m[1]);
    for(const m of f.text.matchAll(/\bimport\s*\{([^{};]+)\}\s*from\s*["'](\.\.?\/[^"'?#\n]+)["']/g)){
      const names=m[1].split(",").map(spec=>spec.trim().split(/\s+as\s+/)).map(([name,local=name])=>({name,local}));
      add(dirJoin(f.path,m[2]),m[2],names);
    }
    for(const m of f.text.matchAll(/\b(?:const|let|var)\s*\{([^{};]+)\}\s*=\s*require\s*\(\s*["'](\.\.?\/[^"'?#\n]+)["']/g)){
      const names=m[1].split(",").map(spec=>spec.trim().split(/\s*:\s*/)).map(([name,local=name])=>({name,local}));
      add(dirJoin(f.path,m[2]),m[2],names);
    }
  } else if (/\.py$/i.test(f.path)) {
    for(const m of f.text.matchAll(/^\s*(?:from\s+([\w.]+)\s+import[ \t]+([\w]+)(?:[ \t]+as[ \t]+(\w+))?|import\s+([\w.]+))/gm)){
      const names=m[2]?[{name:m[2],local:m[3]??m[2]}]:[];
      const mod=m[1]??m[4], rel=mod.match(/^\.+/)?.[0].length??0;
      if(rel) add(dirJoin(f.path,"../".repeat(rel-1)+(mod.slice(rel).replaceAll(".","/") || m[2])),mod,names);
      else {
        const segments=mod.split(".");
        if(segments[0]===folder)segments.shift();
        else if(![...paths].some(p=>p.startsWith(segments[0]+"/") || p===segments[0]+".py"))continue;
        if(segments.length)add(segments.join("/"),mod,names);
      }
    }
  } else if(doc(f.path) || /\.html?$/.test(f.path)){
    for(const m of f.text.matchAll(/(?:\]\(|(?:src|href)=["'])([^ "'()#?:\n]+)(?:#[^ )"']*)?[\)"']/g)){
      if(!m[1].startsWith("/"))add(dirJoin(f.path,m[1]),m[1]);
    }
  }
  return {refs:[...found],bindings,unresolved,missing:[...missing].slice(0,20)};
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

export function suggest(records, goal, options={}) {
  const clauses=goal.split(/\s*(?:[;；\n]|\s+and\s+(?=(?:explain|review|maintain|trace|check|decide|predict|assess|verify|choose)\b)|(?:并且|同时)(?=核查|维护|解释|判断|检查))\s*/iu).filter(Boolean);
  return buildUnits(records, clauses.slice(0,12), options, excerpt);
}
