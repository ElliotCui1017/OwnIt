import { interfaceLanguage, learningLanguage } from "./i18n.js";

const say = (en, zh) => (interfaceLanguage() === "zh-CN" ? zh : en);
const lesson = (en, zh, lang = learningLanguage()) =>
  lang === "zh-CN" ? zh : en;
const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const url = (id) => "/?library=" + encodeURIComponent(id);
const apiPath = (id) => "/api/library/" + id;
function uploadForm(update = false) {
  return (
    '<label class="zip-pick">' +
    say(
      update ? "Upload a new version" : "Open project ZIP",
      update ? "上传新版本" : "打开项目 ZIP",
    ) +
    '<input type="file" accept=".zip,application/zip" data-archive></label><span class="zip-status" role="status"></span>'
  );
}
function bindUpload(root, p) {
  const picker = root.querySelector("[data-archive]");
  picker.onchange = async () => {
    const file = picker.files[0];
    if (!file) return;
    const status = root.querySelector(".zip-status");
    picker.disabled = true;
    try {
      if (file.size > 96 * 1024 * 1024)
        throw Error(
          say("The limit is 96 MiB per ZIP.", "每个 ZIP 上限为 96 MiB。"),
        );
      status.textContent = say(
        "Reading and linking files locally…",
        "正在本机读取文件并分析引用关系…",
      );
      const r = await fetch((p ? apiPath(p.id) : "/api/library") + "/upload", {
        method: "POST",
        headers: {
          "Content-Type": "application/zip",
          "X-Project-Name": encodeURIComponent(
            file.name.replace(/\.zip$/i, ""),
          ),
          "X-Project-Version": String(p?.current || 0),
        },
        body: file,
      });
      const body = await r.json();
      if (!r.ok) throw Error(body.error);
      location.assign(url(body.id));
    } catch (e) {
      status.textContent = e.message;
      picker.disabled = false;
      picker.value = "";
    }
  };
}

export async function libraryShelf(main, api) {
  const section = document.createElement("section");
  section.className = "zip-home";
  main.prepend(section);
  const { projects: list, device } = await api("/api/library?settings=1");
  const render = () => {
    section.innerHTML =
      "<div><h1>" +
      say("Learn your project", "从自己的项目开始学") +
      "</h1><p>" +
      say(
        "Open a ZIP to follow the code, see where decisions are made and ask your next question.",
        "上传项目 ZIP，跟着源码看懂它怎样运行，再问你真正想弄清的问题。",
      ) +
      "</p>" +
      uploadForm() +
      (device
        ? "<p>" +
          say("On-device tutor ready", "本机导师已就绪") +
          " · " +
          esc(device.split(" · ")[0]) +
          "</p>"
        : "") +
      '<p class="hint">' +
      say(
        "Analysis stays on this device. You can review the exact excerpts before asking Agentaus.",
        "项目分析保存在本机。需要 Agentaus 讲解时，可以先看将要发送的原文。",
      ) +
      "</p></div>" +
      (list.length
        ? '<section class="zip-resume"><h2>' +
          say("Continue learning", "继续上次的项目") +
          "</h2>" +
          list
            .map(
              (p) =>
                '<a href="' +
                url(p.id) +
                '">' +
                esc(p.name) +
                " <small>v" +
                p.current +
                "</small></a>",
            )
            .join("") +
          "</section>"
        : "");
    bindUpload(section);
  };
  render();
  document.addEventListener("change", (e) => {
    if (section.isConnected && e.target.matches("[data-ownit-interface]"))
      render();
  });
}

function source(ref, rev, selectable = false) {
  const rows = ref.text
    .split("\n")
    .map(
      (s, i) =>
        "<div><i>" +
        String(ref.start + i) +
        "</i><code>" +
        esc(s) +
        "</code></div>",
    )
    .join("");
  return (
    '<details class="zip-source"><summary>' +
    esc(ref.path) +
    " · L" +
    ref.start +
    "–" +
    ref.end +
    "</summary><small>v" +
    rev +
    " · SHA-256 " +
    esc(ref.hash.slice(0, 12)) +
    (ref.partial ? " · " + say("partial line", "行内节选") : "") +
    "</small><pre>" +
    rows +
    "</pre></details>"
  );
}
function factText(f, lang) {
  const [, kind, a, b, c] = f;
  const v = (s) => "<code>" + esc(s) + "</code>";
  if (kind === "if")
    return lesson(
      "When " +
        v(a) +
        " is true, this branch " +
        (b === "return" ? "returns " : "throws ") +
        v(c) +
        ".",
      "当 " +
        v(a) +
        " 为真，这条分支会" +
        (b === "return" ? "返回 " : "抛出异常 ") +
        v(c) +
        "。",
      lang,
    );
  if (kind === "each")
    return lesson(
      "The loop takes one item at a time from " +
        v(a) +
        " and binds it to " +
        v(b) +
        ".",
      "循环每次从 " + v(a) + " 取一项，交给 " + v(b) + " 处理。",
      lang,
    );
  return lesson(
    "When control reaches this return, the caller receives " + v(a) + ".",
    "执行到这个返回点时，调用方会收到 " + v(a) + "。",
    lang,
  );
}
function localReading(turn) {
  const lang = turn.language,
    learn = (en, zh) => lesson(en, zh, lang);
  let body =
    "<p>" +
    (turn.basis === "orientation"
      ? learn(
          "I could not match this question to a specific rule locally. Start with the project outline below, or ask the tutor to locate the governing code.",
          "本机没有找到能直接回答这个问题的规则。可以先读下面的项目导览，或请导师自动寻找决定结果的代码。",
        )
      : learn(
          "Here is what can be read directly from the selected passages.",
          "下面是从相关原文可以直接读出的内容。",
        )) +
    "</p>";
  const facts = turn.refs
    .flatMap((r) => (r.facts || []).slice(0, 2).map((f) => ({ r, f })))
    .slice(0, 4);
  for (const { r, f } of facts)
    body +=
      "<p>" +
      factText(f, lang) +
      " <small>" +
      esc(r.path) +
      ":" +
      f[0] +
      "</small></p>";
  const doc = turn.refs.find((r) => r.role === "document");
  if (doc) {
    const i = doc.text
      .split("\n")
      .findIndex((s) => s.trim().length > 30 && !/^\s*[#!/<\[|]/.test(s));
    if (i >= 0)
      body +=
        "<blockquote>" +
        esc(doc.text.split("\n")[i]) +
        " <small>" +
        esc(doc.path) +
        ":" +
        (doc.start + i) +
        "</small></blockquote>";
  }
  for (const e of turn.edges.slice(0, 2))
    body +=
      "<p>" +
      learn("At ", "在 ") +
      esc(e.src) +
      ":" +
      e.line +
      learn(", the project refers to ", "，项目引用了 ") +
      esc(e.dst) +
      "。" +
      "</p>";
  if (turn.level === "maintainer" && turn.edges.length)
    body +=
      "<p>" +
      learn(
        "Before changing the dependency, inspect the importing file above for assumptions about the value it receives.",
        "改动被引用的模块前，先检查上面的调用方对返回值有什么要求。",
      ) +
      "</p>";
  if (turn.level === "beginner" && turn.edges.length)
    body +=
      "<p>" +
      learn(
        "An import lets one file use a definition from another. Open the two files in this order and look for what value crosses that boundary.",
        "引用让一个文件使用另一个文件中的定义。按上面的顺序打开两份原文，看看两边传递的是什么值。",
      ) +
      "</p>";
  return body;
}

function showTurn(t) {
  let body = t.steps
    ? t.steps
        .map(
          (s) =>
            "<p>" +
            esc(s.explanation) +
            "</p><blockquote>" +
            esc(s.quote) +
            " <small>" +
            esc(s.path) +
            ":" +
            s.line +
            "</small></blockquote>",
        )
        .join("")
    : localReading(t);
  if (t.prediction)
    body +=
      "<p>" +
      say("Saved prediction", "已保存的预测") +
      " · " +
      esc(t.prediction.answer) +
      " / " +
      say("Expected in the test", "测试原文预期") +
      " · " +
      esc(t.prediction.expected) +
      " <small>" +
      esc(t.prediction.path) +
      ":" +
      t.prediction.line +
      "</small></p>";
  if (t.withheld)
    body +=
      '<p class="hint">' +
      say(
        "Steps without a unique source quote were withheld",
        "没有唯一原文依据的讲解已隐藏",
      ) +
      " · " +
      t.withheld +
      "</p>";
  if (t.gap) body += "<p>" + esc(t.gap) + "</p>";
  if (t.next) body += "<p>" + esc(t.next) + "</p>";
  return (
    '<article class="zip-turn" id="reading-' +
    t.id +
    '"><small>v' +
    t.rev +
    " · " +
    (t.steps ? esc(t.engine || "Agentaus") : say("Local reading", "本机导读")) +
    "</small><h3>" +
    esc(t.question) +
    "</h3>" +
    body +
    t.refs.map((r) => source(r, t.rev)).join("") +
    "</article>"
  );
}
const roles = {
  manifest: ["Project setup", "项目配置"],
  document: ["Read the author's description", "先读作者的说明"],
  source: ["Follow the implementation", "跟踪实现"],
  test: ["See an expected result", "查看预期结果"],
};
const excludedLabels = {
  private_or_generated: [
    "Private configuration or generated files",
    "私人配置或生成目录",
  ],
  special: ["Unsupported or linked entries", "特殊条目或链接"],
  non_source: ["Non-source files", "非源码文件"],
  size: ["Per-file size limit", "超过单文件限制"],
  encoding: ["Encoding", "无法读取的编码"],
  sensitive_or_binary: ["Sensitive or binary content", "敏感或二进制内容"],
};
function outline(p) {
  const c = p.coverage;
  const route = p.overview.route
    .map(
      (e) => "<li>" + esc(e.src) + ":" + e.line + " → " + esc(e.dst) + "</li>",
    )
    .join("");
  return (
    '<section class="zip-overview"><h2>' +
    say("First reading", "项目第一课") +
    "</h2>" +
    (route
      ? "<p>" +
        say(
          "Follow these references from the project files.",
          "顺着项目原文中的引用，可以这样读下去。",
        ) +
        "</p><ol>" +
        route +
        "</ol>"
      : "") +
    p.overview.cards
      .map((r) => {
        let preview = "";
        if (r.role === "document")
          preview =
            r.text
              .split("\n")
              .find((s) => s.trim().length > 20 && !/^\s*[#!/<\[|]/.test(s)) ||
            "";
        if (r.role === "manifest") {
          const line = r.text
            .split("\n")
            .find((s) =>
              /["']?(description|main|name|version)["']?\s*[:=]/.test(s),
            );
          preview = line?.trim() || "";
        }
        return (
          '<div class="zip-chapter"><h3>' +
          say(...roles[r.role]) +
          "</h3>" +
          (preview ? "<p>" + esc(preview) + "</p>" : "") +
          ((r.facts || []).length
            ? "<p>" + factText(r.facts[0]) + "</p>"
            : "") +
          source(r, p.rev) +
          "</div>"
        );
      })
      .join("") +
    '</section><details class="zip-scope"><summary>' +
    say("Analysis coverage", "分析覆盖范围") +
    " · " +
    c.included +
    " / " +
    c.members +
    "</summary><p>" +
    say("Files with syntax analysis", "已进行语法分析的文件") +
    " " +
    c.parsed +
    " · " +
    say("Text only", "仅文本") +
    " " +
    c.text +
    " · " +
    say("Parser fallback", "解析失败后仅保留文本") +
    " " +
    c.fallback +
    " · " +
    say("Resolved references", "已解析的引用") +
    " " +
    c.edges +
    "</p><p>" +
    say("Unresolved or external references", "未解析或外部引用") +
    " " +
    c.unresolved +
    "</p>" +
    c.missing
      .map(
        (m) =>
          "<small>" +
          esc(m.path) +
          ":" +
          m.line +
          " → " +
          esc(m.name) +
          "</small>",
      )
      .join("") +
    Object.entries(c.excluded)
      .map(
        ([k, v]) =>
          "<p>" + say(...(excludedLabels[k] || [k, k])) + " · " + v + "</p>",
      )
      .join("") +
    "<p>" +
    say("Unchanged files reused", "复用未变文件") +
    " " +
    c.reused +
    " · " +
    say("Changed", "修改") +
    " " +
    c.changed +
    " · " +
    say("Added", "新增") +
    " " +
    c.added +
    " · " +
    say("Removed", "移除") +
    " " +
    c.removed +
    "</p><small>ZIP SHA-256 " +
    esc(p.archive) +
    "</small></details>"
  );
}
export async function libraryRoom({ main, api, id, revision }) {
  const key = "ownit-zip-draft/" + id;
  const saved = () => {
    try {
      return JSON.parse(sessionStorage.getItem(key) || "{}");
    } catch {
      return {};
    }
  };
  let p = await api(
    apiPath(id) + (revision ? "?version=" + encodeURIComponent(revision) : ""),
  );
  let latest,
    waiting = false;
  function render() {
    const draft = saved(),
      here = p.turns.filter((t) => t.rev === p.rev);
    latest = here.at(-1);
    const current = p.current === p.rev;
    const prior = (p.retained || [])
      .slice(0, 8)
      .map(
        (t) =>
          '<li><a href="' +
          url(id) +
          "&version=" +
          t.rev +
          "#reading-" +
          t.id +
          '">' +
          esc(t.question) +
          "</a> · " +
          (t.reusable
            ? say("cited files unchanged", "所引文件内容一致")
            : say("some cited files changed", "部分依据已变更")) +
          (t.reusable && t.answer ? "<p>" + esc(t.answer) + "</p>" : "") +
          "</li>",
      )
      .join("");
    const noteRows = p.notes
      .map(
        (n) =>
          "<li>" +
          esc(n.text) +
          " <small>v" +
          n.rev +
          " · " +
          (n.anchors.every((a) => a.applies)
            ? say("cited files unchanged", "所引文件内容一致")
            : say("check changed sources", "需复核变化的依据")) +
          "</small></li>",
      )
      .join("");
    main.innerHTML =
      '<section class="zip-room"><a href="/">' +
      say("All projects", "全部项目") +
      "</a><h1>" +
      esc(p.name) +
      "</h1><p>v" +
      p.rev +
      " · " +
      p.coverage.included +
      " " +
      say("files available locally", "个文件保存在本机") +
      '</p></section><div class="zip-layout"><section class="zip-work">' +
      (current
        ? '<form class="zip-question"><label for="zipQuestion">' +
          say("What would you like to understand?", "你想弄懂什么？") +
          '</label><textarea maxlength="1600" id="zipQuestion" placeholder="' +
          say(
            "What happens first when I start this project?",
            "打开这个项目后，它先做什么？",
          ) +
          '">' +
          esc(draft.question || "") +
          '</textarea><div class="actions"><select aria-label="' +
          say("Learning depth", "学习深度") +
          '" id="zipLevel"><option value="beginner">' +
          say("Start from the basics", "从零讲起") +
          '</option><option value="maintainer">' +
          say("I maintain this project", "我要维护项目") +
          '</option></select><button class="primary" type="submit">' +
          (p.device
            ? say("Ask on this device", "问本机导师")
            : say("Read with sources", "查看本机导读")) +
          "</button>" +
          (p.device
            ? '<button type="button" class="secondary" id="zipQuick">' +
              say("Quick source reading", "快速查看原文导读") +
              "</button>"
            : "") +
          "</div></form>"
        : "") +
      (latest
        ? showTurn(latest)
        : p.device
          ? '<p class="hint">' +
            say(
              "Your on-device tutor finds the relevant files and answers in the selected learning language.",
              "本机导师会自动找相关文件，并用所选学习语言讲解。",
            ) +
            "</p>"
          : "") +
      (current
        ? '<section class="zip-model"><h3>' +
          say("Ask Agentaus", "请 Agentaus 讲解") +
          "</h3><p>" +
          say(
            "Review the exact data before each send. Automatic lookup can use one request to locate the code and one to explain it.",
            "每次发送前均可预览原文。自动找依据最多用一次调用定位，再用一次调用讲解。",
          ) +
          '</p><div class="actions"><button data-model="discover" class="primary">' +
          say("Find sources and explain", "自动找依据并讲解") +
          '</button><button data-model="explain" class="secondary">' +
          say("Explain current reading", "讲解当前选材") +
          "</button></div><details><summary>" +
          say("Sharing scope", "共享范围") +
          '</summary><label><input type="checkbox" id="zipHistory" checked> ' +
          say(
            "Include the last two exchanges in this version",
            "允许带上本版本最近两轮讨论",
          ) +
          "</label>" +
          (latest?.refs || [])
            .map(
              (r) =>
                '<label><input type="checkbox" checked data-share="' +
                esc(r.path) +
                '"> ' +
                esc(r.path) +
                "</label>",
            )
            .join("") +
          "</details>" +
          (!p.configured
            ? "<p>" +
              say(
                "Set AGENTAUS_API_KEY on the local server to enable model explanations.",
                "在本机服务配置 AGENTAUS_API_KEY 后可使用模型讲解。",
              ) +
              "</p>"
            : "") +
          "</section>"
        : "") +
      '<p id="zipFeedback" role="status"></p>' +
      (current && latest
        ? "<details><summary>" +
          say("Save my own explanation", "保存我自己的理解") +
          '</summary><textarea aria-label="' +
          say("My explanation", "我的解释") +
          '" id="zipNote" maxlength="3500"></textarea><button class="secondary" id="saveZipNote">' +
          say("Save with these sources", "连同原文依据保存") +
          "</button></details>"
        : "") +
      (here.length > 1
        ? "<details><summary>" +
          say("Earlier questions", "之前的问题") +
          " · " +
          (here.length - 1) +
          "</summary>" +
          here.slice(0, -1).reverse().map(showTurn).join("") +
          "</details>"
        : "") +
      "</section><aside>" +
      outline(p) +
      "<details><summary>" +
      say("Notes and versions", "笔记和版本") +
      "</summary><ul>" +
      noteRows +
      "</ul>" +
      Array.from(
        { length: p.current },
        (_, i) =>
          '<a href="' +
          url(id) +
          "&version=" +
          (i + 1) +
          '">v' +
          (i + 1) +
          "</a> ",
      ).join("") +
      "</details>" +
      (current ? uploadForm(true) : "") +
      "</aside></div>";
    if (prior)
      main
        .querySelector(".zip-work")
        .insertAdjacentHTML(
          "beforeend",
          '<section class="zip-chapter"><h3>' +
            say("What you can revisit", "可以沿用哪些旧讲解") +
            "</h3><ul>" +
            prior +
            "</ul></section>",
        );
    if (here.length >= 30) {
      const older = document.createElement("button");
      older.textContent = say("Load older readings", "加载更早的导读");
      older.className = "secondary";
      main.querySelector(".zip-work").append(older);
      older.onclick = async () => {
        const earlier = await api(
          apiPath(id) + "?version=" + p.rev + "&before=" + here[0].id,
        );
        older.remove();
        if (earlier.turns.length) {
          p.turns = [...earlier.turns, ...p.turns];
          render();
        }
      };
    }
    const anchor = location.hash.match(/^#reading-(\d+)$/);
    if (anchor) {
      const entry = document.getElementById("reading-" + anchor[1]);
      if (entry) {
        const details = entry.closest("details");
        if (details) details.open = true;
        entry.scrollIntoView();
      }
    }
    const scope = main.querySelector(".zip-scope");
    const more = document.createElement("button");
    more.className = "secondary";
    more.textContent = say("Show file inventory", "查看文件处理清单");
    scope.append(more);
    let offset = 0;
    more.onclick = async () => {
      more.disabled = true;
      try {
        const rows = await api(
          apiPath(id) + "?version=" + p.rev + "&scope=" + offset,
        );
        const list = document.createElement("ul");
        for (const row of rows) {
          const li = document.createElement("li");
          li.textContent =
            row.path +
            " · " +
            (excludedLabels[row.status]
              ? say(...excludedLabels[row.status])
              : row.status);
          list.append(li);
        }
        more.before(list);
        offset += rows.length;
        if (rows.length < 100) more.remove();
        else more.textContent = say("More files", "更多文件");
      } finally {
        more.disabled = false;
      }
    };
    if (latest) {
      const box = document.createElement("details");
      box.innerHTML =
        "<summary>" +
        say(
          "Try a prediction from a project test",
          "用项目中的测试做一次预测",
        ) +
        "</summary><div></div>";
      main.querySelector(".zip-work").append(box);
      const body = box.querySelector("div");
      async function show() {
        try {
          const { practice } = await api(
            apiPath(id) + "?version=" + p.rev + "&practice=" + latest.id,
          );
          if (!practice) {
            body.textContent = say(
              "No simple expected value was found in a test linked to this reading.",
              "这次选材关联的测试中没有找到可直接核对的简单预期值。",
            );
            return;
          }
          body.innerHTML =
            "<p>" +
            say(
              "What value does this test expect?",
              "这条测试预期得到什么值？",
            ) +
            "</p><pre>" +
            esc(practice.context) +
            "</pre><code>" +
            esc(practice.expression) +
            "</code>";
          if (practice.answer !== undefined) {
            body.innerHTML +=
              "<p>" +
              say("Your prediction", "你的预测") +
              " · " +
              esc(practice.answer) +
              "</p><p>" +
              say("Expected in the test", "测试原文中的预期值") +
              " · " +
              esc(practice.expected) +
              "</p><blockquote>" +
              esc(practice.quote) +
              " <small>" +
              esc(practice.path) +
              ":" +
              practice.line +
              "</small></blockquote>";
          } else if (current) {
            body.innerHTML +=
              "<label>" +
              say("Your prediction", "你的预测") +
              '<input maxlength="300"></label><button class="secondary">' +
              say("Compare with the saved test", "与测试原文核对") +
              "</button>";
            const btn = body.querySelector("button");
            btn.onclick = async () => {
              btn.disabled = true;
              try {
                await api(apiPath(id) + "/practice", {
                  rev: p.rev,
                  turn: latest.id,
                  answer: body.querySelector("input").value,
                });
                await show();
              } catch (e) {
                btn.disabled = false;
                main.querySelector("#zipFeedback").textContent = e.message;
              }
            };
          }
        } catch (e) {
          body.textContent = e.message;
        }
      }
      box.ontoggle = () => {
        if (box.open) show();
      };
    }
    if (!current) return;
    bindUpload(main.querySelector("aside"), p);
    const q = main.querySelector("#zipQuestion"),
      level = main.querySelector("#zipLevel");
    level.value = draft.level || latest?.level || "beginner";
    const scopeKey = "ownit-zip-scope/" + id;
    let sharing = {};
    try {
      sharing = JSON.parse(localStorage.getItem(scopeKey) || "{}");
    } catch {}
    const history = main.querySelector("#zipHistory");
    history.checked = sharing.history !== false;
    const skipped = new Set(sharing.omit || []);
    function saveScope() {
      localStorage.setItem(
        scopeKey,
        JSON.stringify({ history: history.checked, omit: [...skipped] }),
      );
    }
    history.onchange = saveScope;
    for (const c of main.querySelectorAll("[data-share]")) {
      c.checked = !skipped.has(c.dataset.share);
      c.onchange = () => {
        if (c.checked) skipped.delete(c.dataset.share);
        else skipped.add(c.dataset.share);
        saveScope();
      };
    }
    function persist() {
      sessionStorage.setItem(
        key,
        JSON.stringify({ question: q.value, level: level.value }),
      );
    }
    q.oninput = persist;
    level.onchange = persist;
    async function perform(task) {
      if (waiting) return;
      waiting = true;
      const buttons = [...main.querySelectorAll("button")];
      buttons.forEach((b) => (b.disabled = true));
      q.disabled = true;
      level.disabled = true;
      const feedback = main.querySelector("#zipFeedback");
      feedback.textContent = say("Working…", "处理中…");
      try {
        await task();
        p = await api(apiPath(id));
        render();
      } catch (e) {
        try {
          p = await api(apiPath(id));
          render();
        } catch {
          buttons.forEach((b) => (b.disabled = false));
        }
        main.querySelector("#zipFeedback").textContent = e.message;
      } finally {
        waiting = false;
      }
    }
    function ask(mode, engine = "agentaus") {
      const question = q.value.trim() || (mode !== "local" && latest?.question);
      if (!question) {
        q.focus();
        return;
      }
      perform(async () => {
        await api(apiPath(id) + "/ask", {
          rev: p.rev,
          request: crypto.randomUUID(),
          question,
          mode,
          engine,
          level: level.value,
          history: history.checked,
          omit: [...skipped],
        });
        q.value = "";
        persist();
      });
    }
    main.querySelector("form").onsubmit = (e) => {
      e.preventDefault();
      ask(p.device ? "discover" : "local", p.device ? "device" : "agentaus");
    };
    const quick = main.querySelector("#zipQuick");
    if (quick) quick.onclick = () => ask("local");
    for (const b of main.querySelectorAll("[data-model]")) {
      b.disabled = !p.configured;
      b.onclick = () => ask(b.dataset.model);
    }
    const save = main.querySelector("#saveZipNote");
    if (save)
      save.onclick = () =>
        perform(() =>
          api(apiPath(id) + "/notes", {
            rev: p.rev,
            turn: latest.id,
            text: main.querySelector("#zipNote").value,
          }),
        );
  }
  render();
  document.addEventListener("change", (e) => {
    if (
      !waiting &&
      e.target.matches("[data-ownit-interface],[data-ownit-learning]")
    )
      render();
  });
}
