import { languageControls, languageName, ui } from "./i18n.js";
import { simplifiedChinese } from "./languages.js";

async function decide(preview) {
  const dialog=document.createElement("dialog");
  dialog.innerHTML=("<h2>" + ui("Send this material to Agentaus?") + "</h2><p class=\"purpose\"></p><p>" + ui("The destination is agentaus.com.au. Only send material you have permission to share. Opening this preview is local.") + "</p><p class=\"warnings\"></p><details><summary>" + ui("Inspect exact data to be sent") + "</summary><pre class=\"anchor\"></pre></details><p class=\"hint\">" + ui("The local check recognizes some common sensitive patterns and can miss others. Go back to edit an import, uncheck a related source, or change your draft. For an already saved excerpt, import an edited version.") + "</p><div class=\"actions\"><button class=\"secondary\" data-cancel>" + ui("Go back") + "</button><button class=\"primary\" data-allow>" + ui("Send this request") + "</button></div>");
  if(preview.canIncludeMap){
    const label=document.createElement("label");
    label.className="share-check";
    label.innerHTML=("<input type=\"checkbox\" data-scope> " + ui("Also allow one decision map using these exact fields if the sources are sufficient. Expires when this import ends or after three minutes."));
    dialog.querySelector(".actions").before(label);
  }
  if (preview.learningLanguage) {
    const preference = document.createElement("p");
    preference.textContent = ui("Learning language for this request") + " · " + languageName(preview.learningLanguage);
    dialog.querySelector(".purpose").after(preference);
    if (preview.learningLanguage === simplifiedChinese) {
      const experimental = document.createElement("p");
      experimental.className = "hint";
      experimental.textContent = ui("Chinese learning is experimental. If this request fails, OwnIt keeps your work. You can choose English and request a new preview.");
      preference.after(experimental);
    }
  }
  const language = document.createElement("div");
  language.className = "preview-language";
  language.innerHTML = languageControls(false);
  dialog.append(language);
  dialog.querySelector(".purpose").textContent=ui(preview.purpose)+ui(". Included fields:")+" "+Object.keys(preview.data).join(", ")+".";
  dialog.querySelector(".warnings").textContent=preview.warnings.map(ui).join(". ");
  dialog.querySelector("pre").textContent=JSON.stringify(preview.data,null,2);
  document.body.append(dialog);dialog.showModal();dialog.querySelector("[data-cancel]").focus();
  let allow;
  try{
    allow=await new Promise(resolve=>{
      dialog.querySelector("[data-cancel]").onclick=()=>resolve(false);
      dialog.querySelector("[data-allow]").onclick=()=>resolve(true);
      dialog.oncancel=e=>{e.preventDefault();resolve(false);};
      dialog.onclose=()=>resolve(false);
    });
    const res=await fetch("/api/sharing/"+preview.id,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({allow,includeMap:allow && dialog.querySelector("[data-scope]")?.checked===true})});
    if(!res.ok)throw Error(ui("This preview is no longer active. Reopen your action."));
    if(allow && dialog.querySelector("[data-scope]")?.checked){
      const status=document.createElement("aside");
      status.className="block";status.setAttribute("role","status");
      status.innerHTML=("<span>" + ui("Checking the sources for this import.") + " </span><button class=\"secondary\">" + ui("Stop before mapping") + "</button>");
      document.body.prepend(status);
      status.querySelector("button").onclick=async e=>{
        e.currentTarget.disabled=true;
        try{
          const r=await fetch("/api/sharing/"+preview.id,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({revoke:true})});
          status.textContent=(await r.json()).revoked?ui("Stopped the upcoming map."):ui("The mapping permission is no longer pending.");
        }catch{status.textContent=ui("Could not confirm stop. Close this tab to disconnect.");}
      };
      return status;
    }
  } finally{dialog.close();dialog.remove();}
}
export async function readSharedResponse(response){
  const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer="",scopeStatus;
  try{
    for(;;){
      const {value,done}=await reader.read();
      if(done)throw Error(ui("The local connection closed before the result arrived. Check your session before trying again."));
      buffer+=value;
      let end;
      while((end=buffer.indexOf("\n"))>=0){
        const message=JSON.parse(buffer.slice(0,end));buffer=buffer.slice(end+1);
        if(message.preview){scopeStatus?.remove();scopeStatus=await decide(message.preview);}
        else if(message.status>=400)throw Error(message.body.error);
        else if(message.body)return message.body;
      }
    }
  }finally{scopeStatus?.remove();await reader.cancel().catch(()=>{});}
}
