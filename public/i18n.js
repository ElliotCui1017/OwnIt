import { defaultLanguage, isLanguage, simplifiedChinese } from "./languages.js";
import { chineseMessages } from "./messages-zh.js";

const interfaceKey = "ownit-interface-language";
const learningKey = "ownit-learning-language";
const languageNames = { en: "English", "zh-CN": "简体中文" };
const messageKeys = Object.keys(chineseMessages);
const messageIndexes = new Map(messageKeys.map((key, index) => [key, index]));
const tokenPrefix = "\uE000" + Math.random().toString(36).slice(2) + "_";
const token = new RegExp(tokenPrefix + "(\\d+)\\uE001", "g");
const attributes = ["aria-label", "aria-description", "placeholder", "title", "alt"];

function preference(key, fallback) {
  try { return globalThis.localStorage?.getItem(key) ?? fallback; }
  catch { return fallback; }
}
function persist(key, value) {
  try { globalThis.localStorage?.setItem(key, value); }
  catch {}
}

let language = preference(interfaceKey, defaultLanguage);
if (!isLanguage(language)) language = defaultLanguage;
let learn = preference(learningKey, defaultLanguage);
// Keep the existing effective choice from bilingual development builds.
if (learn === "interface") {
  learn = language;
  persist(learningKey, learn);
}
if (!isLanguage(learn)) learn = defaultLanguage;
let started = false;

export const interfaceLanguage = () => language;
export const learningLanguage = () => learn;
export const languageName = value => languageNames[value];
export function translate(message, locale = language) {
  return locale === simplifiedChinese && Object.hasOwn(chineseMessages, message) ? chineseMessages[message] : message;
}

// Mark authored strings in markup or textContent. Generated and user text stays unmarked.
function mark(message, forLearning) {
  const id = messageIndexes.get(message);
  return started && id !== undefined ? tokenPrefix + (id + (forLearning ? messageKeys.length : 0)) + "\uE001" : message;
}
export const ui = message => mark(message, false);
export const localTaskText = message => mark(message, true);

export function uiError(message) {
  const response = /^Agentaus returned HTTP (\d{3})\. (.*)$/s.exec(message);
  if (response) return ui("Agentaus returned HTTP") + " " + response[1] + ". " + ui(response[2]);
  const scope = /^(Conflicting sources\.|More context needed\.) (.+) Needed: (.+)$/s.exec(message);
  if (scope) return ui(scope[1]) + " " + scope[2] + " " + ui("Needed:") + " " + scope[3];
  return ui(message);
}

export function learningLanguageControl() {
  return `<label>${ui("Learning language")}
    <select data-ownit-learning><option value="en" lang="en">English</option>
    <option value="zh-CN">${ui("Simplified Chinese (experimental)")}</option></select></label>`;
}

export function languageControls(includeLearning = true) {
  return `<label>${ui("Interface language")}
    <select data-ownit-interface><option value="en" lang="en">English</option><option value="zh-CN" lang="zh-CN">简体中文</option></select>
    </label>${includeLearning ? `${learningLanguageControl()}
    <p class="hint">${ui("English is the supported language for new Agentaus responses. Chinese learning is experimental. Material and answers stay as written.")}</p>` : ""}`;
}

export function startLocalization() {
  if (started) return;
  started = true;
  const bindings = new Map();
  const read = (node, attr) => attr ? node.getAttribute(attr) : node.data;
  const edit = (node, attr, value) => {
    if (attr) node.setAttribute(attr, value);
    else node.data = value;
  };
  const render = value => value.replace(token, (_, id) => {
    const index = Number(id);
    return index < messageKeys.length ? translate(messageKeys[index]) : translate(messageKeys[index - messageKeys.length], learningLanguage());
  });

  function track(node, attr = "") {
    const current = read(node, attr);
    const known = bindings.get(node);
    if (current?.includes(tokenPrefix)) {
      const values = known ?? new Map();
      const display = render(current);
      values.set(attr, { source: current, display });
      bindings.set(node, values);
      if (display !== current) edit(node, attr, display);
    } else if (known?.has(attr) && current !== known.get(attr).display) {
      known.delete(attr);
      if (!known.size) bindings.delete(node);
    }
  }
  function visit(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      track(node);
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      if (node.hasAttribute("data-i18n")) {
        node.textContent = ui(node.dataset.i18n);
        node.removeAttribute("data-i18n");
      }
      if (node.hasAttribute("data-i18n-attrs")) {
        for (const attr of node.dataset.i18nAttrs.split(/\s+/u)) {
          if (attributes.includes(attr) && node.hasAttribute(attr)) node.setAttribute(attr, ui(node.getAttribute(attr)));
        }
        node.removeAttribute("data-i18n-attrs");
      }
      for (const attr of attributes) if (node.hasAttribute(attr)) track(node, attr);
      if (node.matches("[data-ownit-interface]")) node.value = language;
      if (node.matches("[data-ownit-learning]")) node.value = learn;
      for (const child of node.childNodes) visit(child);
    }
  }
  function update() {
    document.documentElement.lang = language;
    for (const [node, values] of bindings) {
      if (!node.isConnected) {
        bindings.delete(node);
        continue;
      }
      for (const [attr, entry] of values) {
        const display = render(entry.source);
        if (read(node, attr) === entry.display && entry.display !== display) {
          entry.display = display;
          edit(node, attr, display);
        }
      }
    }
    for (const select of document.querySelectorAll("[data-ownit-interface]")) select.value = language;
    for (const select of document.querySelectorAll("[data-ownit-learning]")) select.value = learn;
  }

  visit(document.documentElement);
  update();
  new MutationObserver(records => {
    for (const record of records) {
      if (record.type === "attributes") track(record.target, record.attributeName);
      else if (record.type === "characterData") track(record.target);
      else for (const node of record.addedNodes) visit(node);
    }
    for (const node of bindings.keys()) if (!node.isConnected) bindings.delete(node);
  }).observe(document.documentElement, {
    subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: attributes,
  });
  document.addEventListener("change", event => {
    const select = event.target;
    if (select.matches("[data-ownit-interface]") && isLanguage(select.value)) {
      language = select.value;
      persist(interfaceKey, language);
      update();
    } else if (select.matches("[data-ownit-learning]") && isLanguage(select.value)) {
      learn = select.value;
      persist(learningKey, learn);
      update();
    }
  });
}
