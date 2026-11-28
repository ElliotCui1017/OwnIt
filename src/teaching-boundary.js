// Look for visible rejection branches near a named condition. These are source
// witnesses for a teaching check, not a control-flow graph or an execution result.
export function remainingChecks(node,source,request) {
  const lines=source.split("\n");
  const terms=request.match(/\b(?:\w+_\w+|[a-z]+[A-Z]\w*)\b/g)??[];
  for(const term of terms) {
    const at=lines.findIndex(l=>/^\s*if\b/.test(l) && l.includes(term));
    if(at<0)continue;
    const checks=[];
    for(let i=at+1;i<Math.min(lines.length,at+20);i++){
      if(/^\s*(?:}\s*catch|(?:async )?function\b)| · L\d+–\d+$/.test(lines[i]))break;
      if(!/^\s*if\b/.test(lines[i]))continue;
      const start=i;
      while(i+1<lines.length && i<start+6 && !/\b(?:throw|raise|return false)\b/.test(lines[i]) && !/^\s*(?:if\b|}.*catch)/.test(lines[i+1]))i++;
      const branch=lines.slice(start,i+1).join(" ");
      if(!/\b(?:throw|raise|return false)\b/.test(branch) || branch.includes(term))continue;
      const line=lines[start].trim()==="if ("?start+2:start+1;
      checks.push({line,quote:lines[line-1].trim()});
    }
    if(checks.length)return checks.slice(0,5);
  }
  if(/counterexample|exception|sufficient|enough by itself|反例|例外|充分|足够/u.test(request.toLowerCase())){
    const rules=node.basis?.rules??[];
    return rules.filter(r=>r.line!==node.sourceLine).slice(0,5);
  }
  return [];
}
