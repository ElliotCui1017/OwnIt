const data = JSON.parse(document.querySelector("#recordings").textContent);
const lesson = document.querySelector("#lesson");
const tabs = [...document.querySelectorAll("[data-step]")];
const state = { step: 0, goal: "choose", practice: null, practiceHint: false, adaptHint: false,
  attempt: null, fresh: false, suspended: false };
const escapeHtml = value => String(value).replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[character]);
const quote = value => "<blockquote>" + escapeHtml(value) + "</blockquote>";
const details = (title, body, assistance = false) =>
  `<details ${assistance ? "data-assistance" : ""}><summary>${title}</summary>${body}</details>`;
const button = (id, label, className = "") => `<button type="button" id="${id}" class="${className}">${label}</button>`;
const next = label => button("next", label, "primary");
const heading = (label, title, text) => `<p class="eyebrow">${label}</p><h2 id="step-title" tabindex="-1">${title}</h2><p>${text}</p>`;
const layout = (main, side) => `<div class="lesson-grid"><div>${main}</div><div>${side}</div></div>`;
const choice = (group, value, selected, text, locked = false) =>
  `<button type="button" class="option" data-${group}="${value}" aria-pressed="${selected === value}" ${locked ? "disabled" : ""}>${text}</button>`;
const result = (text, good = false) => `<div id="result" role="status" tabindex="-1" class="result ${good ? "good" : ""}">${text}</div>`;

function goalPage() {
  const selecting = state.goal === "choose";
  return layout(
    heading("North Quay Studio", "What are you responsible for?",
      "The studio has one room and two workshops. Choose a role to see what is worth learning from the same brief.") +
    '<div class="pairs" aria-label="Your goal">' +
    choice("goal", "choose", state.goal, "Decide which workshop to run") +
    choice("goal", "book", state.goal, "Check the booking sheet") +
    '</div><div id="result" class="result" tabindex="-1" role="status">' +
    (selecting
      ? "<strong>Learn the trade-off.</strong> Explain what each workshop leaves after setup and how room capacity could change the result. A coordinator can prepare the booking sheet."
      : "<strong>Learn the booking limit.</strong> Check each seat total against both demand and available places. Leave the choice of workshop to the person responsible for it.") +
    '</div><div class="actions">' + next(selecting ? "Try the workshop decision" : "Continue as workshop lead") + "</div>",
    data.brief + '<p class="note">Goal switch: preset illustration. The remaining exercise follows the workshop lead.</p>',
  );
}

function practicePage() {
  const attempt = state.practice;
  return layout(
    heading("Original room · 12 places", "Which workshop leaves more?",
      "You can open a short worked example before choosing. The same task will then count as practice with help.") +
    '<div class="pairs">' +
    choice("practice", "print", attempt?.pick, "Print, because more people will buy seats", attempt) +
    choice("practice", "clay", attempt?.pick, "Clay, because $80 after setup exceeds Print’s $72", attempt) +
    "</div>" +
    (attempt ? result(`<strong>${attempt.pick === "clay" ? "That reasoning fits the brief." : "Buyer count alone misses the costs."}</strong> Print leaves $72 and Clay leaves $80. ${attempt.helped ? "This attempt used in-demo help." : "This attempt had no in-demo hint."} This is still the original room.`, attempt.pick === "clay") : "") +
    '<div class="actions">' + next("Try the changed room") + "</div>",
    `<div class="decision">
      <h3>How is setup counted?</h3>
      <details data-assistance ${state.practiceHint ? "open" : ""}>
        <summary>Open a worked example</summary>
        <p class="note">Saved Agentaus tutor reply from a separate rerun</p>
        ${quote(data.tutor)}
      </details>
      ${details("Read the recorded first attempt", '<p class="note">Scripted learner, earlier workshop run</p>' + quote(data.firstAnswer), true)}
    </div>` + details("Review the original brief and numbers", data.brief),
  );
}

function adaptPage() {
  const attempt = state.attempt;
  const correct = state.fresh ? "clay" : "print";
  const met = attempt && goalEvidence({
    targetChoice: "adapt",
    history: [{ coached: attempt.helped, signal: attempt.pick === correct ? "reasoned" : "prediction_mismatch",
      state: "demonstrated", task: { kind: "Transfer", key: "preset-room" } }],
  }).met;
  const feedback = attempt ? result(
    met ? "<strong>You can stop for this demo goal.</strong> You chose the supported reasoning on a changed task without opening its hint."
      : attempt.pick !== correct ? "<strong>Keep this decision open.</strong> Compare seats that can actually be sold, then subtract each setup cost once."
      : "<strong>Correct practice with help.</strong> Try a fresh case before stopping for an independent goal.", met) : "";
  return layout(
    heading(state.fresh ? "Fresh case · preset" : "Changed room · preset",
      state.fresh ? "The extra seats are available, but demand fell." : "Only Print can use overflow.",
      state.fresh ? "The offer of eight extra places still stands. Print now has 11 confirmed buyers. Clay’s demand, rates and setup are unchanged."
        : "Print now has 18 confirmed buyers and can use eight free extra places. Clay’s demand, rates and setup are unchanged.") +
    '<div class="pairs">' +
    choice("adapt", "print", attempt?.pick, state.fresh
      ? "Print, because its 20 available places can all earn revenue"
      : "Print, because serving 18 buyers leaves $120 versus Clay’s $80", attempt) +
    choice("adapt", "clay", attempt?.pick, state.fresh
      ? "Clay, because Print can sell only 11 seats and leaves $64 versus $80"
      : "Clay, because the original room still limits Print to 12 sales", attempt) +
    "</div>" + feedback +
    '<div class="actions">' + (attempt && !met && !state.fresh ? button("fresh", "Try a fresh case", "primary") : "") +
    next("See what carries forward") + "</div>",
    `<div class="decision"><h3>What would count as enough?</h3>
      <p>Connect the changed constraint to a choice without help on that task. A preset choice here only demonstrates how OwnIt records this distinction.</p>
      <details data-assistance ${state.adaptHint ? "open" : ""}><summary>Show the calculation method</summary><p>Use the smaller of buyers and places for each workshop. Multiply by contribution per seat, then subtract setup once.</p></details>
      ${details("Read the recorded changed-room attempt", '<p class="note">Scripted learner and saved Agentaus review on the 18-buyer task</p>' +
        quote(data.transferAnswer) + quote(data.transferReview), !state.fresh)}
    </div>` + details("Review the original rates and setup", data.brief),
  );
}

function revisionPage() {
  const [release, retry] = data.revision;
  const action = state.suspended ? data.suspendedAction : release.action;
  return layout(
    heading("Desk A · a separate fictional case", "What has to be learned again?",
      "A revised operating rule changes when a failed scan goes to the retry tray. The rule for releasing a batch stays the same.") +
    `<div class="pairs"><article class="decision"><h3>Release · ${action === "carry" ? "earlier evidence still applies" : "needs a new check"}</h3>
      <p>${escapeHtml(release.newQuote)}</p>
      ${details("Original answer remains available", quote(release.oldAnswer))}
    </article><article class="decision"><h3>Retry · recheck after revision</h3>
      <p>${escapeHtml(retry.newQuote)}</p>
      ${details("Earlier rule and answer", quote(retry.oldQuote) + quote(retry.oldAnswer))}
    </article></div>`,
    `<div class="decision"><h3>Reusing evidence is reversible</h3>
      <p>Set aside the release answer to see its effect. The original stays readable while its support is withdrawn from the revision.</p>
      <div class="actions">${button("dispute", state.suspended ? "Restore the source answer" : "Set aside the source answer")}</div>
      ${result(state.suspended ? "Reused support withdrawn. Release and retry need attention." : "Only the changed retry decision needs a fresh check.", !state.suspended)}
      <p class="note">Saved comparison and preset dispute. Both outcomes use OwnIt’s evidence rules.</p>
    </div><div class="actions"><a href="#trial">Try this on your own work</a></div>`,
  );
}

const pages = [goalPage, practicePage, adaptPage, revisionPage];
function render(focus) {
  for (const tab of tabs) {
    if (Number(tab.dataset.step) === state.step) tab.setAttribute("aria-current", "step");
    else tab.removeAttribute("aria-current");
  }
  lesson.innerHTML = pages[state.step]();
  if (focus) lesson.querySelector(focus)?.focus();
}
function go(step) {
  state.step = step;
  render("#step-title");
}
for (const tab of tabs) tab.onclick = () => go(Number(tab.dataset.step));
lesson.addEventListener("toggle", event => {
  if (event.target.matches("details[data-assistance]") && event.target.isConnected && event.target.open) {
    if (state.step === 1) state.practiceHint = true;
    if (state.step === 2) state.adaptHint = true;
  }
}, true);
lesson.addEventListener("click", event => {
  const control = event.target.closest("button");
  if (!control) return;
  const { goal, practice, adapt } = control.dataset;
  if (goal) {
    state.goal = goal;
    render('[data-goal="' + goal + '"]');
  } else if (practice || adapt) {
    const openedHint = practice ? state.practiceHint : state.adaptHint;
    const answer = { pick: practice ?? adapt, helped: openedHint || Boolean(lesson.querySelector("details[data-assistance][open]")) };
    if (practice) state.practice = answer;
    else state.attempt = answer;
    render("#result");
  } else if (control.id === "next") {
    go(state.step + 1);
  } else if (control.id === "fresh") {
    state.fresh = true;
    state.adaptHint = false;
    state.attempt = null;
    render("#step-title");
  } else if (control.id === "dispute") {
    state.suspended = !state.suspended;
    render("#result");
  }
});
document.querySelector("#feedback").onclick = () => {
  const link = document.createElement("a");
  const url = URL.createObjectURL(new Blob([data.feedback], { type: "text/plain;charset=utf-8" }));
  link.href = url;
  link.download = "OwnIt-feedback.txt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
const owner = location.hostname.match(/^([a-z\d-]+)\.github\.io$/i)?.[1];
const project = location.pathname.split("/")[1];
if (owner && /^[a-z\d][a-z\d_.-]*$/i.test(project)) {
  const source = document.querySelector("#repository");
  source.href = "https://github.com/" + owner + "/" + project;
  source.hidden = false;
}
render();
