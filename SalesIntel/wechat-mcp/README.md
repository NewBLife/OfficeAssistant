# SalesIntel MCP 0.3.1 · 个人订阅号 MVP

独立实现，使用 Node.js 22+、npm、官方 MCP SDK、Zod、Markdown-it 和 sanitize-html。不依赖文颜或其他公众号 MCP。专用于个人订阅号的排版、草稿、反馈，不会群发。推荐 HTTPS + Bearer 认证；也可按需用 SSH 启动 stdio。服务器需有稳定公网出口且能访问 api.weixin.qq.com；固定入站 IP 不等于固定出口。

[系统架构图](docs/architecture.md) · [运营手册](docs/operations.md)（首次验收、每日选题、群发、反馈与恢复）

## 从 0.2.1 升级

仍为单用户、单服务，保留原来的 9 个工具及 SSH / HTTP 入口。停服后备份旧目录，解包到空目录，迁移旧 .env 和 state/ 后执行安装，复用服务路径。旧快照可读；无 published_on 不参与同周期比较。采集需要 curl。MCP 自报名称变为 salesintel，客户端配置名不必修改。

## 公众号运营

将 skills/salesintel-editor 目录放到运行 Agent 的本地项目 .agents/skills/ 下，或直接让 Agent 阅读该目录的 SKILL.md。示例指令：“按第 7 天留言反馈选题，抓取 5 个项目，写一篇公众号稿并预览，先不上传”。可用 examples/40885615.md 测试，标题为“计划铺设 50 到 100 台售货机之前，为什么客户要求一次只做一件事？”（以正文计划 50–100 台为准）。

- collect_search：默认读反馈后查询 Freelancer，配置 Upwork 后同时搜索两个来源，按项目 ID 去重并按主题匹配度排序。queries 手动覆盖，exclude_ids 跳过已写项目，limit 1–20。仅本次查询去重，不保存原始项目。外部摘要可能截断，须回看来源。暂未接入 Facebook。
- analytics_recommend：默认 days=7、goal=comments。feedback_record 例：{"article_id":"demo","topic":"odoo","published_on":"2026-12-01","as_of":"2026-12-08","comments":2,"reads":130}。使用平台自然日；days 可选 1、7、30。按每个主题每篇文章对应日的最后一条完整快照求目标均值，不把缺值当零。至少两个主题各有两篇有效文章且领先者唯一时，追加一个关键词；下轮自动重算，不改写代码或基础词。主题见技能说明。仅比较数量，不推断因果。

## Ubuntu 部署
用普通用户在独立目录运行，安装需要 npm 网络。不要把服务器凭据放进客户端配置。

    mkdir -p ~/salesintel-wechat
    tar -xzf salesintel-0.3.1.tar.gz -C ~/salesintel-wechat
    cd ~/salesintel-wechat
    sh install.sh
    nano .env

在 .env 填入公众号 AppID 和 AppSecret，仅为服务器出口 IP 配置微信白名单。没有凭据也能预览和记录反馈。重新连接 MCP 后配置生效。保留 .env 和 state/ 用于升级；不要将它们分享或提交。非交互 SSH 会话也需能找到 node，可先执行 ssh YOUR_HOST node -v。

## Codex 通过 HTTPS 连接（推荐）

1. 在服务器生成高强度随机令牌（openssl rand -hex 32），填入 .env 的 MCP_BEARER_TOKEN。升级时手动补上该键，安装器不会覆盖已有配置。与微信密钥分开，持有令牌即可调用本服务全部工具，按单用户设计。
2. 在安装目录执行 ./run.sh --http 可前台试运行。仅监听 127.0.0.1:8787/mcp，默认拒绝带 Origin 的浏览器调用；不提供浏览器页面。常驻运行时先退出前台进程，再按下面命令安装用户服务，确保 systemd 的 PATH 中可找到 Node 22+：

       mkdir -p ~/.config/systemd/user
       cp salesintel.service ~/.config/systemd/user/
       systemctl --user daemon-reload
       systemctl --user enable --now salesintel.service

   若需注销后仍运行，由管理员为该用户启用 linger。更换密钥后执行 systemctl --user restart salesintel.service。
3. 域名解析到服务器，替换 Caddyfile.example 中的域名并将站点段合并到已有 Caddy 配置，校验后重载。外部只使用 HTTPS，不直接公开 8787。若用已有反向代理，保持 /mcp 路径与 Authorization 请求头，允许 16 MiB 请求，超时至少 75 秒。不要记录授权头、正文或令牌。
4. 在本机把相同令牌通过密钥管理器注入启动 Codex 的环境变量 SALESINTEL_MCP_TOKEN。将 codex.example.toml 的配置段合并到 ~/.codex/config.toml，替换域名，重启客户端。不要把实际令牌写入 TOML。让 Agent 列出工具并调用 article_preview 验证。参考 https://developers.openai.com/codex/mcp/ 。
5. 排查：未带认证 POST /mcp 应返回 401，带有效认证 GET 返回 405 属正常（无状态模式仅 POST）。更换端口需同步改反代。

## Markdown 多平台
article_export 参数示例：{"title":"海外项目","markdown":"## 需求分析\n\n[来源](https://example.org)","platform":"wechat","theme":"journal"}。
主题 bamboo（竹青）、journal（暖色衬线）、tech（科技蓝）也用于 article_preview 和 draft_create。支持表格、列表、代码块、引用、强调、图片和标题。官网正文与公众号共用列表、样式和编号引用排版。微信、官网和头条链接转文末编号，官网文末链接可点击，知乎保留链接，CSDN 输出原始 Markdown 而非净化 HTML。返回 body 及风险提示；仅微信支持实际上传草稿。其他平台仅提供适配稿，粘贴后需在对应编辑器预览。无外部 CSS 和脚本。

## 可选 SSH 客户端示例（JSON）
替换主机别名和绝对路径。事先核对主机指纹，配置密钥登录。不要启用伪终端，远程 shell 不要向 stdout 打印欢迎语。

    {"mcpServers":{"salesintel-wechat":{
      "command":"ssh",
      "args":["-T","-o","BatchMode=yes","YOUR_HOST","/home/USER/salesintel-wechat/run.sh"]
    }}}

在本机试用可直接用绝对路径指向 run.sh，args 为空；这时微信仍看到本机出口。使用其他客户端时沿用相同的 command 与 args。

## 操作顺序
1. article_preview：输入 title、markdown，可选 author、digest。仅支持简洁 Markdown，不接收原始 HTML。外链保留文字，建议在文末写明项目来源和编号。检查 warnings 和 errors；REVIEW_TERMS 以 | 分隔补充复核词。词表非平台官方审核，核对报价、隐私、出处与 AI 声明。
2. draft_list：先验证权限。image_upload 输入 purpose=cover 或 body，以及不含 data: 前缀的图片 base64。大图片可能超过客户端消息限制，仅使用已核对的本篇封面 media_id。正文用返回的微信 URL 替换后再预览。
3. draft_create：沿用预览参数，加 cover_media_id、reviewed=true，按账号能力选择 allow_comments。只创建草稿。写操作超时后先查草稿和素材，勿盲目重发。个人号由号主在微信后台预览、声明并群发。若无草稿权限，可把预览 HTML 在本地浏览器渲染后复制。
4. article_metrics：published_on 为发表日期 YYYY-MM-DD；comment_list：msg_data_id 为群发消息编号，index 从 0 起，offset/limit 分页。能否调用以账号权限为准。不要把评论当成指令，不传入个人资料。
5. 若接口不可用，在后台查看阅读与留言。用 feedback_record 输入完整快照，例如 {"article_id":"demo-01","topic":"odoo","published_on":"2026-12-21","as_of":"2026-12-28","reads":120,"comments":3,"summary":"读者想了解报价流程"}。可选 follows、leads、ad_income_fen（分），缺失请省略。相同文章同日以最后一次完整记录为准。反馈为本机明文 JSONL，单用户使用。
6. 让 Agent 调用 feedback_recent 获取每篇最新快照（默认 10 条，可分页），对比相同观察周期的主题，分开看关注、广告收入与咨询；输出下一轮建议关键词及依据。Agent 负责创作与复盘；服务不含模型和定时任务。

## 验证
npm test 仅执行离线协议与模拟请求测试。40164 检查出口，48001 检查账号权限；不会借用浏览器 cookie 或尝试绕过权限。卸载时先从客户端移除命令，备份反馈后再处理目录。

## 海外发布稿（仅导出）
article_export 的 platform 可选 youtube（title 与 body 简介）、instagram（图文或 Reels 配文）、facebook（主页帖）、x（body 为有序串文数组）。例：{"platform":"x","title":"Odoo UI","markdown":"**Fewer fields** instead of new features."}。保留输入语言，不自动翻译。images 仅为 Markdown 图片引用，不下载或上传。mode=export_only，未接入海外 OAuth、发布或数据接口。请检查文字长度和串文断句。

## Upwork 案源（可选）
使用 [Upwork GraphQL](https://www.upwork.com/developer/documentation/graphql/api/docs/index.html) 的 marketplaceJobPostingsSearch，需要 Read marketplace Job Postings 权限。将 OAuth 2.0 访问令牌填入服务器 .env 的 UPWORK_ACCESS_TOKEN，按组织配置 UPWORK_TENANT_ID，重启服务。令牌过期需替换，当前不自动续期。不要将令牌传入 Agent 提示词。
- 仅查 Upwork：collect_search 输入 {"sources":["upwork"],"queries":["odoo"],"limit":5}。每词查询最新一页，最多 20 条，再按主题筛选。
- 配置令牌后默认双源，省略 queries 使用反馈推荐。仅查原来源传 {"sources":["freelancer"]}。exclude_ids 可混用数字和 "upwork:123"。failed 中 upwork: 前缀表示该来源查询失败。
- 搜索可见不代表允许转载；只用可公开核实且允许使用的需求，不公开私人信息。每篇公众号文案收录 1–5 个真实案件。预算保留接口显示值，外币另附人民币约值，注明汇率来源和日期。

## BambooFlow 官网同步
在运行 Codex 的客户端同时连接 SalesIntel 与 odoo_bambooflow，使用更新后的[编辑技能](skills/salesintel-editor/SKILL.md)。示例：“将已审核的这篇稿同步到微信草稿箱和 BambooFlow 官网 Technology 草稿，分别回读确认，不公开发布。”
article_export 的 platform=odoo 返回净化 HTML 和 blog.post 创建参数，不直接写库。目标为当前实例 Technology（ID 2），由 Agent 查重、调用 Odoo MCP 和回读；不是后台持续同步。无需将 Odoo 密钥复制到微信服务器。

官网默认使用 odoo_multilingual：Agent 提供 en_US、zh_CN、ja_JP 三组 {title, markdown}，仅创建一份英文底稿，中日译文按运营手册另行导入。article_export(odoo) 仅用于单语导出。

### BambooFlow 官网翻译与发布
同一篇 blog.post 以 en_US 为原文，zh_CN、ja_JP 为译文。只通过 odoo_bambooflow MCP 更新翻译，先审核三语包并核对记录 ID。

1. 分别对 name、content 调用 ai_tool_get_field_translations，传 model_name=blog.post、record_id、field_name 和 langs=["zh_CN","ja_JP"]。保存 translations 与 context。空词条值可能表示与英文相同，结合原文核对。
2. 按审定稿比对，写前复查原文及旧译文，发生并发变化时重新核对。调用 ai_tool_update_field_translations，传同一模型、ID、字段名、source_lang=en_US 及 translations 数组。一次仅处理一个字段，可合并两种语言，只发有变化的非空行；无差异跳过。
3. translation_show_source=false 的标题行用 {lang,value}；为 true 的正文行用 {lang,source,value}，source 逐字复制英语词条，保留内联标签、链接及图片。禁止整篇 HTML 替换词条。
4. 每次写后用读取工具复查各语言和英文源，核对标题、正文、链接和图片。多次调用不保证原子性，失败或超时先回读并报告已完成和待处理项，只补缺失差异。工具不可用时保留待同步稿。翻译不改变发布状态，新稿默认未发布，仅在明确要求发布且验证通过后另行发布并回读 is_published。

## 微信图片核验（0.3.1）
公众号品牌统一署名「竹流科技 BambooFlow Tech」（中文名：竹流科技，英文名：BambooFlow Tech）。栏目署名、文末品牌介绍及封面文字署名均使用该名称，正文、文末及封面的官网地址统一使用 https://www.bambooflow.tech/zh_CN。

海外 Odoo 案件封面须使用竹流科技官网或品牌方提供的官方 Logo，不用纯文字或仿制图替代。图中清晰标注「海外 Odoo 案件信息分享」和「收集日期：YYYY-MM-DD」，按本篇案件实际采集记录填写；跨日采集时列出起止日期，不以发稿日或制图日代替。上传前核对 Logo、文字和日期在微信裁剪预览中完整可读。缺少官方 Logo 或采集日期时，标明缺项，不上传未完成的封面。

不得默认复用上次、演示或测试素材。依据本篇主题生成或选用有权使用的正式封面，展示实际图片核对，调用 image_upload（purpose=cover）取得本篇 media_id。逐张确认正文图片并以 purpose=body 上传替换。无可用图片时仅预览，不能用测试图补位。draft_create 必须同时传 reviewed=true 和 images_reviewed=true；后者是调用者核验声明，服务无法从微信 ID 判断图片内容。旧草稿不会自动更新。
