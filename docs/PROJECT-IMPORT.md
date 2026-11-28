# From a folder to a project learning path · V1.11.0

## 从一项责任开始

假设你接手 OwnIt，需要向别人说明哪些内容可以发给模型。打开本机项目导入，选择项目文件夹，填写「核查材料外发授权」。展开建议单元里的文件和行号，先读入口，再看分享规则和调用处。可以取消无关文件、换行段、增删关联材料、修改目标与前置项，或移除整个建议单元。保存路径后就能离开。此时已保存的是你打算学习的内容，还没有作答记录。[本机项目导入](http://127.0.0.1:4328/?scan=1)

下次回到「项目」，选择今天需要负责的单元。已有学习记录时，路径会考虑前置项、个人目标、所需深度和短时访问偏好。打开尚未学习的单元，先核对外发预览。Agentaus 只在获得已有分享授权后检查材料充分性和分析决定。如果缺少被调用的规则，可回到「编辑单元材料」补入对应行，再预览。单次输入沿用最多四份材料、组装后 12,000 字符的限制。

要系统学习 OwnIt 自身，可直接走预先编排的六单元入口，从一次导入出发，依次选择外发授权、请求与响应、理解及迁移评估、版本证据或双语规则。该路线仍使用固定公开源版本，便于核对原题和旧回执。若要学手头的新版本，用文件夹导入选择当前材料。[OwnIt 完整自学入口](http://127.0.0.1:4328/?project=ownit) · [六个单元的责任、题目和停止条件](PROJECT-PATHS.md)

## What happens on your device

The browser enumerates the files you select. It filters hidden paths, common configuration and credential names, dependency directories, generated output and other unsupported formats. It then checks readable UTF-8 text for binary data and common secret patterns. Inspect the excerpts before approving them. A scan reads at most 600 candidate files, 1 MiB per file and 24 MiB in total. For a larger project, select the relevant subfolder. The browser never executes the selected program. Saving a plan persists the approved excerpts, goals, source identities and links in the local SQLite workspace. Closing the page discards the in-memory inventory.

A declared Node entry comes from package metadata. A possible entry uses filenames and visible references. Relative JavaScript imports, selected Python imports and local document links supply literal reference candidates. Goal terms rank files and matching passages. The suggested prerequisites and order are editable hypotheses. Dynamic dispatch, generated imports and unfamiliar terminology can require a human to select the appropriate sources. A folder preserves relative paths. When individually selected files share a basename, use the containing folder to distinguish them.

The original pasted-text import and manual project organizer remain available. The folder route saves the separate steps of mapping every individual session, attaching each session and specifying its initial prerequisite links. Opening a unit uses the ordinary material, sufficiency, consent and study flow. Project setup produces no understanding evidence. Each supported claim still points to a specific decision and answer. Independent transfer, disputes, delegation and stopping rules retain their original scopes. [Single-artifact workflow](../README.md) · [Project evidence rules](PROJECT-PATHS.md)

## 文件变化与历史作答

1. 在项目页选择「重新核对项目文件」并重新选择文件夹。OwnIt 用单元内的相对路径区分同名文件，用原始字节的 SHA-256 辨认文件版本。若相同行段移到新位置且可以唯一定位，可重新找到它。
2. 检查每个直接用到该文件的单元。文件变了但选段相同，可在审阅后采用这段文字。若已作答的单元选段有实质变化，原答保留在旧会话；先预览修订材料，再通过原有 Understanding Debt Diff 比较两版并选择要采用的后继会话。差异判断细化到具体决定，可能沿用原答，也可能要求重验。
3. 前置项发生变化时，下游单元会提示核对所依赖的假设。待上游明确后，用户可确认下游适用范围。如果实际依据也变了，可以编辑该单元材料。重新选择时缺少某个路径，只能证明本次没有读到它。重命名需要主动选择和核对新路径。撤回原始作答后，下游引用按已有证据规则重新计算。[修订及证据测试](../tests/project.test.js)

## What the browser actually found

Chrome selected real folders, entered each goal, accepted the default proposal and inspected the saved local path. The OwnIt input was the public V1.10.0 tree. The two unrelated packages came from CPython 3.14.6. All six paths had zero pre-existing or newly created study sessions and zero provider requests. The receipt includes paths, SHA-256 values, line ranges, sizes and prerequisite choices. [Measured paths](../experiments/project-scan-cases.json) · [Reproduce with your own public checkouts](../scripts/scan-cases.js)

| Selected folder | Responsibility | Saved units | Main source selected for the decision |
| --- | --- | --- | --- |
| OwnIt, 131 eligible text files | Review sharing consent | 2 | `src/sharing.js` |
| OwnIt, same folder | Maintain revision evidence | 3 | `src/continuity.js`, after overview and priority rules |
| wsgiref, 7 eligible files | Check response headers | 2 | `headers.py` |
| wsgiref, same folder | Validate a WSGI application | 2 | `validate.py` |
| xmlrpc, 3 eligible files | Maintain client transport | 2 | `client.py` |
| xmlrpc, same folder | Explain server dispatch | 3 | `server.py` |

The xmlrpc case also illustrates the limits of file-level references. A server imports client utilities, so its proposal includes a client prerequisite. The learner can remove that unit or pick the precise utility before studying. A separate mobile Chrome journey checked exclusions, two prerequisites, a missing reference, cancellation before dispatch, two scoped mock provider operations for one unit, and retaining the original session after a source edit. A historical comparison replay preserved original support for one decision and reopened another. No learner answered a question in the new project trials. [Browser regression](../scripts/scan-browser.js) · [Historical comparison](../experiments/continuity/journey.json)

## 辅导反例、费用与尚待验证的问题

V1.10.0 的一次英文讲解让人容易以为收到 `finish_reason: stop` 就能接受响应。现在，当问题与可见的后续拒绝条件相符时，辅导请求会一并给出那些源码行，请模型说明一个会改变结论的反例。用户也可主动要求检查例外。应用核对引用及反例所在的依据行。源码片段以外的条件、运行时分派及模型对业务含义的误判，仍需要读者追问或检查实际源码。[旧讲解](../experiments/project-tutor.json) · [条件检验](../tests/scanner.test.js)

本轮仅为这项机制进行了一次真实英文 Agentaus 调用，回执记录 5,619 tokens、3.122 秒，未提供最终金额。模型举出正常停止但消息为空、适配器仍拒绝的例子。首次保存失败，因为模型逐字引用了连续两行，旧校验仅识别单行。修复后以同一响应在浏览器重放，讲解和反例均可见。实时失败和回放成功分别保留；未再次付费请求。没有提交真人或模拟学员答案。界面语言和学习语言继续独立，中文 AI 输出维持实验性。[原始回执](../experiments/boundary-tutor.json) · [回放程序](../scripts/project-browser.js)

从最初的 Understanding Debt，到面向责任的停止条件、修订和迁移、材料授权、双语学习，再到 V1.10.0 的项目路径，持续保留的是「谁在什么条件下对哪个决定给出过什么解释」。这次把建立路径的工作提前到选定责任与材料时。建议能否帮一位真实接手者选中首要风险、缩短学习时间，或在数周后独立完成一次修改，仍需要自愿的真实使用来回答。[发展过程与历史验收](PROJECT-PATHS.md) · [早期产品验收](PRODUCT-ACCEPTANCE.md)

The first public Linux run passed the Node checks on all three platforms and timed out while headless Chrome was selecting the fixture directory. The folder regression now opens the visible picker button and supplies its directory through the browser chooser. The Linux job runs desktop Chrome under a virtual display with a runner-owned fixture directory. [First CI run](https://github.com/ElliotCui1017/OwnIt/actions/runs/46197283999)

## Managed rollback

From the internal checkout run `./scripts/stable.ps1 -Revision v1.10.0` to return to the previous managed version. The launcher backs up SQLite before switching. The V1.10.0 client can open its existing sessions and manual paths. Use V1.11.0 to resume file-based plans and review their source versions. To return to this release use `./scripts/stable.ps1 -Revision v1.11.0`. [Release and backup procedure](../CONTRIBUTING.md)
