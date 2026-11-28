import { ui } from "./i18n.js";

export async function fileExcerpt(file) {
  if (file.size > 1024 * 1024) throw Error(ui("Choose a UTF-8 text file up to 1 MiB, or paste the relevant lines."));
  const content = (await file.text()).replace(/\r\n?/g,"\n");
  if (content.includes("\0") || content.includes("\uFFFD"))
    throw Error(ui("Choose a readable UTF-8 text file."));
  if (content.length <= 12000) return content;
  const lines = content.split("\n");
  const dialog = document.createElement("dialog");
  dialog.innerHTML = `<h2>${ui("Select a local excerpt")}</h2><p class="file-info"></p>
    <label>${ui("First line")}<input type="number" data-start min="1" value="1"></label>
    <label>${ui("Last line")}<input type="number" data-end min="1"></label>
    <p class="hint"></p><pre class="anchor"></pre><div class="actions">
    <button class="secondary" data-close>${ui("Go back")}</button><button class="primary" data-use>${ui("Use these lines")}</button></div>`;
  const start = dialog.querySelector("[data-start]"), end = dialog.querySelector("[data-end]");
  const use = dialog.querySelector("[data-use]");
  start.max = end.max = lines.length;
  end.value = Math.min(lines.length,20);
  dialog.querySelector(".file-info").textContent = file.name + " · " + lines.length + " " + ui("lines");
  let selected;
  function preview() {
    const a=start.valueAsNumber, b=end.valueAsNumber;
    selected = Number.isInteger(a) && Number.isInteger(b) && a>=1 && b>=a && b<=lines.length ? lines.slice(a-1,b).join("\n") : "";
    dialog.querySelector("pre").textContent = selected.slice(0,12000);
    dialog.querySelector(".hint").textContent = selected.length + " " + ui("/ 12,000 chars");
    use.disabled = !selected.trim() || selected.length>12000;
  }
  dialog.oninput=preview;
  preview();
  document.body.append(dialog);
  dialog.showModal();
  try {
    return await new Promise(resolve=>{
      use.onclick=()=>{if(!use.disabled)dialog.close("use");};
      dialog.querySelector("[data-close]").onclick=()=>dialog.close();
      dialog.onclose=()=>resolve(dialog.returnValue==="use"?selected:null);
    });
  } finally { dialog.remove(); }
}

export function materialEditor(container, initial = [], onChange = () => {}, onError = () => {}){
  const rows=container.querySelector("[data-rows]"),add=container.querySelector("[data-add]");
  const entries = () => [...rows.children].map(box => ({
    label: box.querySelector(".text-input").value,
    text: box.querySelector("textarea").value,
    include: box.querySelector("[data-include]").checked,
  }));
  const changed = () => onChange(entries());
  function append(label="",text="",include=true){
    if(rows.children.length>=3)return;
    const box=document.createElement("section");box.className="block";
    box.innerHTML=("<label><input type=\"checkbox\" data-include checked> " + ui("Include this related source") + "</label><input class=\"text-input\" aria-label=\"" + ui("Source label") + "\" maxlength=\"100\" placeholder=\"" + ui("Source label, e.g. release policy") + "\"><textarea class=\"source\" aria-label=\"" + ui("Related excerpt") + "\" maxlength=\"12000\" placeholder=\"" + ui("Paste the relevant rule or code") + "\"></textarea><button class=\"minor\" data-remove>" + ui("Remove source") + "</button>");
    box.querySelector(".text-input").value=label;box.querySelector("textarea").value=text;
    box.querySelector("[data-include]").checked=include;
    const file = document.createElement("input");
    file.type="file"; file.hidden=true;
    const choose=document.createElement("button");
    choose.type="button"; choose.className="minor"; choose.textContent=ui("↑ Open file");
    choose.onclick=()=>file.click();
    file.onchange=async()=>{
      const item=file.files[0];
      if(!item)return;
      try {
        const content=await fileExcerpt(item);
        if(content===null || !box.isConnected)return;
        box.querySelector(".text-input").value=item.name.slice(0,100);
        box.querySelector("textarea").value=content;
        changed();
      } catch(error) {onError(error.message);}
      finally {file.value="";}
    };
    box.append(choose,file);
    box.querySelector("[data-remove]").onclick=()=>{box.remove();add.hidden=false;changed();};
    rows.append(box);add.hidden=rows.children.length>=3;
  }
  for (const { label, text, include } of initial) append(label, text, include);
  if (initial.length) container.open = true;
  rows.addEventListener("input", changed);
  add.onclick=()=>{append();changed();rows.lastElementChild.querySelector(".text-input").focus();};
  return {
    append(label, text) { append(label, text); changed(); },
    clear() { rows.replaceChildren(); add.hidden = false; },
    selected: () => entries().filter(entry => entry.include).map(({ label, text }) => ({ label, text })),
  };
}
export function sourceReferences(s,refs,escape){
  if(!s.materials || !refs?.length)return "";
  const lines=s.source.split("\n");
  return '<ul>'+refs.map(line=>{
    const m=s.materials.find(m=>line>=m.start && line<=m.end);
    return m?"<li><strong>"+escape(m.label)+(" " + ui("· line") + " ")+(line-m.start+1)+"</strong><br>"+escape(lines[line-1])+"</li>":"";
  }).join("")+"</ul>";
}
