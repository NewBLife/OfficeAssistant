# SalesIntel 0.5.0｜系统架构图

[部署入口](../README.md) · [运营手册](operations.md) · [邮件规格](superpowers/specs/2026-12-29-email-design.md) · [邮件实施计划](superpowers/plans/2026-12-29-email-integration.md)

**一个 MCP 服务，四个原有业务模块和一个可选邮件模块。** 创作留在 Codex。实线表示当前调用或数据流，虚线表示可选触发或人工交接。推荐部署时，微信只看到 Ubuntu 的网络出口；本地直接启动服务则没有这个效果。

```mermaid
flowchart TB
  subgraph Local["本地 · 运营端"]
    owner["号主"] --> agent["Codex Agent + 编辑技能<br/>选题、创作、复盘"]
    timer["Codex 定时任务（未启用）"] -.-> agent
  end
  subgraph Host["Ubuntu · 固定公网出口"]
    proxy["Caddy · HTTPS"] --> auth["POST /mcp · Bearer 认证<br/>127.0.0.1:8787"]
    auth --> gateway["MCP 工具注册与参数校验"]
    stdio["SSH + stdio（备选）"] --> gateway
    gateway --> collect["采集 · collect"]
    gateway --> render["排版与检查 · render"]
    gateway --> publish["素材与草稿 · publish"]
    gateway --> analytics["反馈与策略 · analytics"]
    gateway --> mail["邮件模块 · 可选配置"]
    mail -->|记录发送状态和关联 ID| ledger[("服务端邮件台账 · 按账号隔离")]
    publish -->|再次检查稿件| render
    analytics -->|追加快照| state[("state/feedback.jsonl")]
    state -->|同周期样本| strategy["按目标计算推荐词"]
    strategy --> analytics
    strategy -->|未指定 queries 时| collect
    publish --> wx["微信适配器 · 服务端凭据"]
    analytics -->|阅读与留言查询| wx
  end
  agent --> proxy
  agent -.-> stdio
  collect --> freelancer["Freelancer 公开项目"]
  agent --> upwork["Upwork 官方 MCP · 客户端 OAuth"]
  mail -->|只读采集、回复与退信| inbox["业务邮箱 · IMAP 或 POP3"]
  mail -->|逐人投递| smtp["SMTP 服务"]
  wx --> api["微信公众平台 API"]
  api --> draft["公众号草稿箱"]
  draft -.-> owner
  owner -.->|审核、声明、群发| live["已发表文章"]
  live -.->|后台数据或接口结果经核对后回填| agent
```

## 一篇稿件如何进入下一轮选题

```mermaid
sequenceDiagram
  participant A as Codex
  participant M as SalesIntel MCP
  participant H as 号主
  A->>M: analytics_recommend + collect_search（同一周期和目标）
  M-->>A: 样本量、推荐词、候选项目、失败项
  A->>A: 查原文、去重、撰写 Markdown
  A->>M: article_preview
  M-->>A: 预览、错误与警告
  A-->>H: 提交样稿和来源
  opt 已审核、明确要求写入且有权限
    A->>M: draft_list → 按需 image_upload → draft_create
    M-->>A: 草稿 media_id
  end
  H->>H: 微信后台预览并群发（无草稿权限时手工排版）
  H-->>A: 发表日期、文章链接、群发编号与序号
  alt 有数据权限
    A->>M: article_metrics / comment_list
    M-->>A: 待匹配的数据
  else 权限不足
    H-->>A: 后台真实累计数据
  end
  A->>M: feedback_record（核对后写完整快照）
  A->>M: analytics_recommend → collect_search
  M-->>A: 下一轮候选，停止本轮
```

## 代码与状态边界

| 责任 | 入口 | 说明 |
|---|---|---|
| 编排与生成 | [编辑技能](../skills/salesintel-editor/SKILL.md) | 模型在客户端；服务不唤醒 Agent，不自动审批 |
| 接入 | [HTTP](../http.mjs)、[stdio](../server.mjs)、[网关](../gateway.mjs) | 两种入口共用工具；HTTP 令牌是全权限单用户凭据 |
| 采集 | [collect](../packages/collect/index.mjs) | 支持 Freelancer 和试验性 Lancers；Upwork 由 Agent 直连官方 MCP；不保存跨轮项目历史 |
| 排版 | [render](../packages/render/index.mjs) | 预览、风险提示、多平台导出；不代表平台审核通过 |
| 微信写入 | [publish](../packages/publish/index.mjs)、[微信适配器](../adapters/platforms/wechat.mjs) | 图片和草稿留在微信，不提供群发工具 |
| 复盘 | [analytics](../packages/analytics/index.mjs)、[策略](../packages/analytics/strategy.mjs) | 服务端明文快照，按请求重算；不是模型训练 |
| 邮件（可选） | [邮件工具](../packages/mail/index.mjs) | 邮箱候选独立返回，邮件反馈不进入公众号快照；未配置不影响现有工具 |

**尚未实现：** Facebook 案源、跨平台自动发布、短视频上传、多租户隔离及任务队列。头条、知乎、CSDN 和海外平台目前只导出文稿。未来开放 SaaS 前，应先按租户隔离凭据和数据，再将长耗时采集、视频处理与发布重试拆成独立任务。

## 邮件采集、分发和反馈

```mermaid
flowchart LR
  inbox["业务收件箱"] --> read["IMAP 只读 / POP3 有限扫描"]
  read --> classify["按邮件标识区分候选、回复和退信"]
  classify -->|普通来信| collect["mail_collect · 候选和来源标识"]
  collect --> agent["Codex · 与公开来源一起选题"]
  agent -->|审定稿和明确收件人| preview["mail_preview · 不发信"]
  preview -->|显式发信调用| send["mail_send · 逐人投递"]
  send -->|先预留，后更新结果| ledger[("邮件发送台账")]
  send --> smtp["SMTP 服务"] --> recipient["指定媒体联系人"]
  recipient -.->|回复| inbox
  smtp -.->|退信| inbox
  classify -->|回复及退信| feedback["mail_feedback · 分发反馈"]
  ledger -->|Message-ID → 文章、批次、收件人| feedback
  feedback -->|接受、回复、退信分别报告| agent
```

邮件工具复用现有 MCP 入口；可在服务端配置多个邮箱账号及各自的用户名和密码，每个账号可独立启用收信和发信。MCP 通过账号别名选择邮箱，不接收或返回密码；邮件来源 ID、发送批次和反馈归因按账号隔离。SMTP 接受不等于送达；投递结果不明时，先核对，不自动重发。邮件台账不保存原始正文或邮箱凭据。

## 官网分发分支
同一份审定 Markdown → SalesIntel odoo_multilingual → Codex 查重 → odoo_bambooflow MCP → blog.post 未发布草稿 → 回读核对。两个 MCP 独立授权，单侧失败只补失败侧。

官网默认使用 odoo_multilingual：Agent 提供 en_US、zh_CN、ja_JP 三组 {title, markdown}，仅创建一份英文底稿，中日译文按运营手册另行导入。article_export(odoo) 仅用于单语导出。

### BambooFlow 官网翻译与发布
同一篇 blog.post 以 en_US 为原文，zh_CN、ja_JP 为译文。只通过 odoo_bambooflow MCP 更新翻译，先审核三语包并核对记录 ID。

1. 分别对 name、content 调用 ai_tool_get_field_translations，传 model_name=blog.post、record_id、field_name 和 langs=["zh_CN","ja_JP"]。保存 translations 与 context。空词条值可能表示与英文相同，结合原文核对。
2. 按审定稿比对，写前复查原文及旧译文，发生并发变化时重新核对。调用 ai_tool_update_field_translations，传同一模型、ID、字段名、source_lang=en_US 及 translations 数组。一次仅处理一个字段，可合并两种语言，只发有变化的非空行；无差异跳过。
3. translation_show_source=false 的标题行用 {lang,value}；为 true 的正文行用 {lang,source,value}，source 逐字复制英语词条，保留内联标签、链接及图片。禁止整篇 HTML 替换词条。
4. 每次写后用读取工具复查各语言和英文源，核对标题、正文、链接和图片。多次调用不保证原子性，失败或超时先回读并报告已完成和待处理项，只补缺失差异。工具不可用时保留待同步稿。翻译不改变发布状态，新稿默认未发布，仅在明确要求发布且验证通过后另行发布并回读 is_published。

### 生态资讯（独立于案件与邮件）

Agent → ecosystem_search（GitHub 固定来源） / ecosystem_verify（白名单网页元数据） → 编辑复核 → ecosystem_record（显式写入） → state/ecosystem.sqlite。ecosystem_history 读取历史、期次和回执。单语/三语导出根据内容类型选择栏目 3 或 6，不发布。发布仍由已授权的微信及 Odoo 工具分别完成。
