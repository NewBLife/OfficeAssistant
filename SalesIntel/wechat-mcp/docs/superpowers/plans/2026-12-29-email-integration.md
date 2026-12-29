# SalesIntel 邮件集成 Implementation Plan

**目标：** 在同一个 SalesIntel MCP 中提供邮件信息采集、SMTP 媒体分发和回复／退信归因。

**架构：** 网关按能力配置注册邮件工具；协议适配器负责传输，邮件模块负责归类、排版和投递编排。投递台账独立于公众号反馈，既不改变现有公开项目搜索，也不另开服务。

**技术栈：** Node.js ESM、MCP SDK、Zod、现有 Markdown/HTML 清洗器；[ImapFlow](https://imapflow.com/docs/api/imapflow-client/)（IMAP）、[MailParser](https://nodemailer.com/extras/mailparser)（MIME）、[Nodemailer](https://nodemailer.com/smtp)（SMTP）、Node TLS（POP3S）。邮件台账用 Node 22.13+ 的内置 SQLite，仅在使用台账时加载；现有非邮件入口保持原 Node 22+ 要求。Node 版本不足时邮件台账工具返回可操作的升级提示。

**依据：** [邮件集成规格](../specs/2026-12-29-email-design.md) · [架构图](../../architecture.md)。

## 约束与接口

以下路径和运行命令均从 SalesIntel MCP 项目根目录起算。保留现有 12 个工具的默认注册、输入和返回结构。支持多个服务器端邮箱账号；每个账号的 SMTP 与收信独立启用，不安排自动收发，不增加订阅、附件分发或阅读追踪。启用后的工具沿用同一个 MCP 令牌权限。配置及正文不输出到日志，不允许工具参数覆盖主机、凭据或发件账号。

所有邮件工具都接受可选的 `account_id`；只有一个可用账号支持对应能力时才允许省略。未知别名、无对应能力或存在多个候选时明确报错，不跨账号回退。

| MCP 工具 | 启用条件 | 输入 → 输出 |
|---|---|---|
| `mail_preview` | 任一邮件能力启用 | `{subject, markdown, recipients}` → `{account_id, from?, subject, text, html, recipients}` |
| `mail_collect` | 收信启用 | `{since?, from?, subject?, limit?}` → `{items, scanned, truncated, skipped}` |
| `mail_read` | 收信启用 | `{id}` → `{id, subject, from, date, text, truncated}` |
| `mail_send` | SMTP 启用 | `{article_id, batch_id, subject, markdown, recipients}` → `{batch_id, deliveries}` |
| `mail_feedback` | 收信启用 | `{since?, limit?}` → `{events, unmatched_bounces, scanned, truncated, skipped}` |

默认范围为最近 30 天；`since` 为 ISO 日期，`limit` 默认 20、最大 50；扫描至多 100 封，原始邮件上限 2 MiB，摘要至多 1,800 字符，读取正文至多 20,000 字符。每批 1–5 个不同地址。无发信台账时，收信仍可采集，退信列为未匹配。

## 审查重点

- 配置残缺不影响旧工具（任务 1）。
- IMAP 邮箱重建和 POP3 重新编号不会把旧标识指向另一封邮件（任务 2）。
- SMTP 已接收但无法落账时，重试不会再投递（任务 3–4）。
- 无 STARTTLS 的服务端不会导致明文投递（任务 4）。
- 同标题或多个候选出站邮件不构成可靠归因（任务 5）。

## 任务 1：配置、适配器和 MCP 接线

**文件：** 新增 `packages/mail/config.mjs`、`packages/mail/index.mjs`、`test/mail/config.test.mjs`；修改 `gateway.mjs`、`package.json`、`package-lock.json`、`.env.example`。

- [ ] 写测试：无配置时工具仍为 12 个；收信／SMTP 单启用时只注册本能力的工具加预览；收信启用但缺凭据时原工具仍可用，报错只包含缺失配置键；另测两个账号不串用凭据、账号省略规则和一个坏配置不影响另一个。
- [ ] 运行 `node --test test/mail/config.test.mjs`，确认新配置测试先失败。
- [ ] 实现 `mailConfig(env)`，读取 `MAIL_ACCOUNTS=editor,research` 形式的账号别名清单。别名格式为小写字母开头、最多 32 位小写字母／数字／下划线，不允许重复。每个账号用 `MAIL_<ID大写>_` 前缀配置 `INBOUND_PROTOCOL=imap|pop3`、`INBOUND_HOST/PORT/USER/PASSWORD`、`IMAP_FOLDER`（默认 INBOX），以及 `SMTP_HOST/PORT/USER/PASSWORD/FROM/TLS`。例如 `MAIL_EDITOR_SMTP_USER` 和 `MAIL_EDITOR_SMTP_PASSWORD` 只写入服务器端配置，不进客户端或仓库。返回以别名索引的账号配置，各能力为 disabled、ready 或 invalid；TLS 默认 implicit，也允许 starttls。收信首版采用隐式 TLS，默认 IMAP 993／POP3 995；SMTP 默认按 TLS 模式选 465／587。
- [ ] 在 `createMcp` 注入可替换的邮件依赖，将 `registerMail(tool, {config, state, adapters})` 接入既有注册函数；默认按环境构建，不改变 WeChat、HTTP 或 stdio 入口。SMTP 标注为写操作。先接线与能力判定，具体工具随任务 2–5 注册，不对外发布中间版本。
- [ ] 将 npm 测试脚本扩到 `node --test test.mjs test/mail/*.test.mjs`；运行 `npm test`，既有工具和配置测试通过。

## 任务 2：只读收信与 MIME

**文件：** 新增 `adapters/mail/{imap,pop3}.mjs`、`packages/mail/{message,inbox}.mjs`、`test/mail/inbox.test.mjs`。

- [ ] 写协议测试：IMAP SELECT 使用只读模式且获取正文用 PEEK；UIDVALIDITY 变化拒绝旧标识；POP3 在同一会话以 UIDL 找回当前序号，邮件序号改变不影响读取，不发送 DELE；缺 UIDL 明确失败。另测试跨账号标识不解析、超限邮件跳过和坏 MIME 不拖垮整次列表。
- [ ] 运行 `node --test test/mail/inbox.test.mjs`，确认新适配器测试先失败。
- [ ] 实现 `createImap(config)` 和 `createPop3(config)`，均提供 `scan({since,from,subject,maxScan,maxBytes}) → {messages,scanned,truncated,skipped}` 与 `read({id,maxBytes}) → message`。每条 message 含稳定 ID 和原始字节。ID 带来源命名空间：账号别名、连接身份及目录摘要＋IMAP UIDVALIDITY/UID 或 POP3 UIDL。IMAP 尽量服务端过滤；POP3 使用 TLS 会话内的 UIDL、LIST、有限 RETR，最后 QUIT；实现多行结束和点转义处理。对两协议设操作期限、字节预算及可预期错误。
- [ ] 实现 `parseMessage(message)`，解码主题、发件人、日期、正文和线程头；忽略普通附件，HTML 仅转成文本，不取远端内容；为标准 multipart/report 保留后续匹配所需的投递状态及原件头。POP3 日期使用可解析的邮件头日期；日期不明计入跳过，不虚构到达日期。
- [ ] 运行收信测试和 `npm test`，确认输入限制和原有工具均通过。

## 任务 3：离线预览与发送台账

**文件：** 新增 `packages/mail/{preview,ledger}.mjs`、`test/mail/ledger.test.mjs`；修改 `packages/mail/index.mjs`。

- [ ] 写测试：预览无需网络，正文输出无脚本、远程图片和追踪资源；同批次改变内容或收件人返回冲突；两个独立台账连接同时尝试领取同一收件人，只有一个成功；重开台账后，未结算记录不再被自动领取。
- [ ] 运行 `node --test test/mail/ledger.test.mjs`，确认预览、冲突与领取测试先失败。
- [ ] 实现 `previewMail({subject,markdown,recipients}) → {subject,text,html,recipients}`，复用现有 Markdown 与清洗逻辑。邮箱地址去空白，仅归一化域名部分；禁止标题换行并对内容长度作输入校验。
- [ ] 实现 `openMailLedger(state) → {ensureBatch, claim, finish, deliveries, findByMessageIds}`，在服务状态目录维护 `mail.sqlite`。以 `(account_id,batch_id)` 固定文章、规范化收件人清单和内容指纹，以 `(account_id,batch_id,recipient)` 唯一约束投递，用短事务完成排他领取及 Message-ID 分配；事务结束后才能联网。保存状态、关联标识和时间，不保存正文及凭据。持久化状态为 pending、accepted、retryable、permanent_failure、unknown；领取不到 pending 时返回不可重发，查询端对未结算状态不宣称已接受。
- [ ] 运行台账测试，确认重开及并发行为；注册 `mail_preview`。

## 任务 4：SMTP 投递与恢复

**文件：** 新增 `adapters/mail/smtp.mjs`、`packages/mail/send.mjs`、`test/mail/send.test.mjs`；修改 `packages/mail/index.mjs`。

- [ ] 写测试：多收件人逐封且 envelope 只有目标地址；明确 4xx 可在同批次重试，5xx 不重试；已接受、发送中断、结算失败均不自动二次投递；并发调用只投递一次；STARTTLS 不可用不能降级。
- [ ] 运行 `node --test test/mail/send.test.mjs`，确认新投递测试先失败。
- [ ] 实现 `createSmtp(config).send({recipient,messageId,subject,text,html}) → {status}`。启用证书校验，STARTTLS 设为强制；关闭文件和 URL 访问、传输日志及自动重试。只将能明确证明未接受的 SMTP 响应归为可重试或永久失败；连接中断或其他不确定结果归 unknown。
- [ ] 实现 `sendBatch(args,{smtp,ledger}) → {batch_id,deliveries}`：校验和渲染 → 固定批次 → 逐人领取 → SMTP → 写最终状态。响应只包含收件人、Message-ID 和安全状态；发送成功但落账失败时维持不可重发。
- [ ] 注册 `mail_send`；运行投递测试及 `npm test`。

## 任务 5：信息采集、反馈归因及发布验收

**文件：** 新增 `packages/mail/feedback.mjs`、`test/mail/workflow.test.mjs`；修改 `packages/mail/{inbox,index}.mjs`、`README.md`、`docs/operations.md`、`docs/architecture.md`。

- [ ] 写测试：普通邮件进入采集并能按 ID 回读；已关联回复和退信不进入候选；重复扫描同一来源只计一次；不同账号复用批次 ID 不冲突，跨账号引用不匹配；标准退信按原件 Message-ID 匹配，只有同标题不能匹配；多封出站邮件均可能时不强行归因。验证 POP3 部分扫描返回范围提示。
- [ ] 运行 `node --test test/mail/workflow.test.mjs`，确认新业务测试先失败。
- [ ] 实现 `classifyFeedback(parsed, ledger) → event | unmatched_bounce | null`。仅查当前账号的发送台账；优先用明确的直接回复或原邮件标识，只在唯一可信命中时关联；区分临时延迟与永久退信。事件返回 `{id,kind,article_id,batch_id,recipient,date}`，以来源 ID 去重；反馈可按请求重扫，不累计写重复快照。
- [ ] 注册 `mail_collect`、`mail_read`、`mail_feedback`；采集返回脱敏摘要及来源标识，读取正文单独调用，现有 `collect_search` 不注册邮件来源。反馈单列 SMTP 接受、回复、退信，未匹配退信不写入文章统计。
- [ ] 用模拟协议和 MCP 测试验证两种入口的工具枚举、认证、邮件流程和配置关闭回归。运行 `npm ci` 后 `npm test`；确认现有部署包包含新增目录和锁文件。更新环境变量、投递核对、状态库备份与 Ubuntu 部署步骤；实际通过验收后再把架构图的「规划」标记改为已实现。
- [ ] 如有可用业务测试邮箱且已明确授权测试收件人，再做 TLS 连通、单发、回复和退信联调；未执行的实际投递验证单独标注，不用模拟结果代替。
