# 来源与增量规则

## 来源准入

- 海外：Freelancer、Upwork 官方接口优先。Lancers 通过 sources=["lancers"] 单词逐次试查，编号 lancers:数字；仅接受可核验的公开结构化详情，access_restricted 时停止，不绕过限制。CrowdWorks、Workana、PeoplePerHour、Guru 在适配器未上线时只做合规公开补检，标注覆盖范围；仅摘要不能入选。
- 国内：猪八戒、程序员客栈、公开采购公告优先。仅收明确 Odoo 交付，排除泛 ERP、独立 AI、广告、课程、长期招聘和无范围顾问。核对报名和投标截止，排除中标、撤销、终止。
- 禁止调用闲鱼和小红书。按原始平台及主机名边界拦截 goofish.com、xianyu.com、2.taobao.com、xiaohongshu.com、xhslink.com 和子域；邮件、短链、转载、每次跳转均须检查，无法核实不跟进。区域按发布市场，不按语言推断。

## Upwork 官方 MCP

由 Codex 直连 https://mcp.upwork.com/mcp。不要把 upwork 传入 SalesIntel 的 sources 或把其编号传入 exclude_ids。只读搜索，不保存职位、不投标、不发消息。

1. 调用官方 list_accounts 选择有权限的 Freelancer 账号。首次使用 find_jobs 前先用 get_tool_help 查看当前参数。按工具要求传 org_uid，仅在客户端调用中使用，不写入公开内容或台账。
2. 对 Odoo 先用 find_jobs 的 action=search、params={"title":"Odoo"}。筛选条件放在 params 里，不放在顶层。再按交叉和 AI 组独立搜索，query 的语义扩展可能带来无关结果。用 action=get 核实交付、可申请状态、公开链接和发布时间。只按原文分类。
3. 按官方帮助续页，检查 hasMore、next_cursor。未登录、工具缺失、限流、查询失败或游标异常时标明该路未完成，不记为空，不推进水位；继续其他平台。不得改用服务端凭据。
4. 每个检索组独立使用本地 route，例如 {"source":"upwork","region":"overseas","group":"odoo-title","channel":"official_mcp"}。旧编号仍参与去重。仅对成功响应提取分页摘要作为 save 的 pages：每页保留 jobs（每项只含 id，使用完整数字字符串）、hasMore、next_cursor 和该页请求的 cursor（首页为空或省略）。不得将失败响应转换为空页。审核记录 id 统一用 upwork:完整数字字符串，禁止转 JS 数值。每页所有编号须有审核结论；未知时间待核。

## SalesIntel 分组搜索

每平台每组独立查，单次最多 6 词、20 条、500 个排除 ID。Freelancer 用数字，Lancers 用 lancers:数字字符串。完整历史另查台账。以下请求参数及 next_cursor → cursor 规则仅用于 SalesIntel。

~~~json
{"days":7,"goal":"follows","sources":["freelancer"],"topic":"odoo","strict_topic":true,"queries":["Odoo","Odoo implementation","Odoo customization","Odoo migration","Odoo integration","Odoo support"],"limit":20}
~~~

| 组 | 查询词 |
|---|---|
| 日本 | Odoo 導入、Odoo 開発、Odoo カスタマイズ、Odoo 連携、Odoo 保守 |
| 欧洲及拉美 | implementación Odoo、integración Odoo、implantação Odoo、migration Odoo |
| 国内 | Odoo 实施、Odoo 二次开发、Odoo 升级、Odoo 运维、Odoo 外包、Odoo 接口开发 |
| odoo_ai | Odoo AI agent、Odoo MCP、Odoo AI OCR、Odoo LLM、Odoo 智能客服 |
| ai | AI automation、AI agent、RAG、intelligent document processing |

核对原文要求交付的内容，不凭检索词归类。Odoo 与具体 AI 能力同时交付才归交叉类，n8n、MCP 和普通接口本身不证明 AI。证据不足待核，不把自动匹配直接用于成稿。

## 分页与断点

以平台、地区、词组、实际渠道分路，固定本次截止 T。首次回溯七天，此后从成功时间减 12 小时补齐，故障超过七天仍补齐。published_since 传含时区时间。保持查询和排除项不变，将 next_cursor 传给 cursor，过滤后空页也继续。遇到重复页、错误、截断、部分失败不推进水位。网页补检不能替代 API 成功。

核对申请状态、原始发布时间及时区，时间未知列待核，不算新增或回溯。按编号、规范原文 URL、已知客户＋名称＋核心需求查重；跨平台比较预算、日期、交付和引用，证据不足不自动合并。只有整路全部分页核验并落库后才推进至 T。

## 本地台账操作（在项目根目录执行，Node 22.13+）

所有命令从标准输入读取 JSON；不把私人邮件或凭据传入命令。旧台账未迁移前同时查旧记录。只读试跑不执行 save、select 或 output。

1. node scripts/cases.mjs window：输入 {"route":{"source":"freelancer","region":"overseas","group":"odoo-en","channel":"api"}}，取回 published_since、until。
2. node scripts/cases.mjs save：提交相同 route、until、逐页原响应数组 pages 及审核后的 records。每条需 id、url、title、topic、published_at（未知为 null）、checked_at、decision（verified/review/rejected）、evidence（公开证据位置或淘汰原因）；日期带时区，预算转为含计价方式的文字。complete=false 时不得视为全量完成。
3. node scripts/cases.mjs candidates：输入 topic、since、until，先查新增，不足再查七天。核对原页后用 node scripts/cases.mjs select 登记 {"date":"北京时间YYYY-MM-DD","ids":[内部编号1,内部编号2]}。
4. node scripts/cases.mjs status：输入 date，先核对已完成端。确认平台回读后用 node scripts/cases.mjs output 登记 date、channel（wechat/odoo）、ref（回读编号字符串）。超时先查平台，不凭本地空结果直接重建。
