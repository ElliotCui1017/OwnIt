import { ui } from "./i18n.js";
export function materialEditor(container, initial = [], onChange = () => {}){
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
