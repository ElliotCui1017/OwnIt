# Learn a project with OwnIt · V1.10.0

Open **Projects → Learn the OwnIt project** in the local app. With no key you can follow the route, switch responsibilities, read the pinned excerpts and open twelve starting questions. An answer, a request for teaching or a new version comparison uses the ordinary per-request Agentaus preview. Interface and learning languages remain independent. [Local project path](http://127.0.0.1:4328/?project=ownit) · [Public source studied](https://github.com/ElliotCui1017/OwnIt/tree/ba563676efe1b44d13ed879db5e7c76ce39882cd)

## 从哪里开始

先打开「追踪一次导入」。浏览器把选中的文本交给本机 Node 服务。本机服务在需要 AI 时展示外发预览，得到授权后调用 Agentaus，会话存进本机 SQLite 数据库。沿标出的源码行画出这几个环节，再选择自己要负责的终点。

| 你需要做什么 | 纳入本次目标的单元，按学习顺序排列 |
| --- | --- |
| 能向别人说明数据何时会离开本机 | 追踪一次导入 → 核查材料外发授权 |
| 维护模型适配器 | 追踪一次导入 → 外发授权 → Agentaus 请求和响应 |
| 解释评估，或维护历史证据 | 追踪一次导入 → 理解评估及迁移。维护版本证据时，再加入原答、修订及撤回 |
| 为学习者选择语言 | 追踪一次导入 → 外发授权 → Agentaus 请求和响应 → 双语设置及实验局限 |
| 梳理完整项目 | 打开全部六个单元。每张卡片都列出自己的前置单元 |

时间紧时勾选「我大约有 10 分钟」。路径会先考虑前置单元。在责任与风险相当时，短时访问优先给出当前能做、投入较小的一项决定。可以先读源码、写自己的预测，也可以先求助。需要负责修改时，在决定页将深度改为「应对变化的情境」。可以委托的部分，记下交给谁或用什么结果核查。目标以外的单元仍可在切换目标后打开。

展开「各项决定的证据与责任范围」，可以回到对应的会话及具体作答。路径的停止条件只涉及这次选择的责任和深度。某个决定的一次成功不会填满同一单元的其他决定。被委托或暂缓的决定仍显示其处理方式。项目页读取会话的当前证据，帮助、质疑、删除、目标变化和修订都可能改变推荐。

## Use your own project

1. Use the normal import for one decision. Open a local UTF-8 file or paste an excerpt. Files up to 1 MiB can be read locally. For text longer than 12,000 characters, select a line range in the local preview. You can add related excerpts and uncheck any you want to keep local. The original combined import limit is 12,000 characters.
2. Create a named path under **Projects**. Add the saved sessions that belong together, beginning with the overview. Each new unit can name one earlier prerequisite. Select the last responsibility you need to include its prerequisites. You can also select the whole path.
3. If a file changes, **A project file changed** shows units that name that source and their downstream dependencies. These are candidates for inspection. Compare the revised excerpt through **Add a revision** and the existing Understanding Debt Diff. Choose **Use this compared revision** to point the unit at the saved successor. Two branches can be inspected before choosing. The original answer and its date stay in their own session.
4. Project links and prerequisite choices are local SQLite metadata. Project deletion removes the collection. Sessions can be managed separately. Custom paths use the source labels supplied at import. Files with the same label can appear together, and renames or unstated dependencies need human review. The app reads only files the learner selects.

## Why the project path exists

The earliest Understanding Debt experiments compared an answer, its reasoning and its source. V1.0–1.1 added tutoring, a way to dispute a judgment, and a stopping rule for each responsibility. V1.2–1.4 followed answers across revisions, transfer tasks and later visits. V1.5–1.7 added source study, selected companion materials and explicit permission for sharing. V1.8 brought these into a managed local workspace with a public screening snapshot. V1.9–1.9.1 added two interfaces, separate learning languages and recoverable drafts. Project paths reuse these sessions, judgments and revision links. [Product acceptance](PRODUCT-ACCEPTANCE.md) · [Language validation](BILINGUAL-VALIDATION.md) · [Frozen screening snapshot](https://github.com/ElliotCui1017/OwnIt/tree/a0e41ba2e833013c51cd4814d22e0c1dceed46b6)

## What was checked

- The V1.9.1 source track had three chapters on two historical queues and a return check. Of six files sampled for the proposed broader track, three individually exceeded 12,000 characters. Before building the path view we traced privacy, revision maintenance and language support to two, three and four units respectively. The delivered case includes 18 line ranges checked against public commit `ba56367`. Its six session excerpts take 2,329–3,957 characters each. The published snapshot makes this exercise reproducible offline. [Pinned material and questions](../study/ownit-v191.json)
- A Chrome journey at 320 px switched goals, selected one decision for a short visit, opened a session in the Chinese interface with English learning, returned to the selected path and canceled a tutor preview. The file-import replay selected three lines from a larger file and excluded a companion source. Only the selected lines appeared in the preview. A new custom collection survived refresh. These checks used zero new provider calls. [Browser journey](../scripts/project-browser.js)
- A disposable SQLite workspace reused a historical Agentaus comparison. One decision pointed at the original answer and another required rechecking. Disputing the original or raising the required depth reopened the decision. Removing the original removed the derived support. Removing the linked session left its unit visibly unavailable. [Regression](../tests/project.test.js) · [Historical inputs and receipts](../experiments/continuity/journey.json)
- One live English tutor request used only the public provider unit, its local question context and a scripted question about `finish_reason`. The isolated browser compared the exact preview with the expected envelope before allowing dispatch. Agentaus reported 5,392 tokens and the adapter took 2.714 seconds. No final charge was returned. The app saved an exact source citation. The reply described truncation correctly but implied that `stop` suffices for acceptance. The code also checks the message content, parses the JSON and applies further contract checks where applicable. The second starting question now asks the learner to trace an empty message after `stop`. An earlier test harness attempt stopped before dispatch because it compared an omitted optional JSON field with JavaScript `undefined`. No learner answers were submitted in these project browser journeys. [Measured response](../experiments/project-tutor.json)
- Chinese AI output retains its experimental status. Whether the suggested prerequisite order fits a real maintainer, whether a short visit feels manageable, and whether a later source change saves anyone relearning effort still require voluntary human use. A learner can record where they stopped and which previous answer they actually reused.

## Release and rollback

The managed launcher backs up the personal SQLite database before switching. V1.10.0 adds one table for local project links. Existing session records keep their format. The earlier release can still open those sessions. On the internal checkout, use `./scripts/stable.ps1 -Revision v1.10.0` to run this release or `./scripts/stable.ps1 -Revision v1.9.1` for the previous version. [Release and backup procedure](../CONTRIBUTING.md)
