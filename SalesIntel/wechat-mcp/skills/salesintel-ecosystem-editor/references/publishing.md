# 图文与发布检查

## 配图

使用 imagegen 按本期真实业务动作制作两张独立图片。淡色自然光、竹绿点缀、主角与环境清晰；例如财务核对发票、顾问验证订单同步或仓库扫码。拒绝暗色霓虹、空色块、测试素材和虚构客户截图。

- 微信 900×383，使用官方原版 Logo、“竹流科技 BambooFlow Tech”、Odoo ERP 生态简报、实际日期和官网地址，核对横版及中央方形裁切。
- 官网用无字 16:9 场景图，标题区留白，不嵌日期。正文图不重复封面；有字按语言分别制作。逐张核对授权、实际画面、匿名访问及图片解码。

## 微信

分页 draft_list 按日期、标题和事件查重。image_upload 分 cover/body 上传，正文改用微信地址。article_preview 使用 bamboo；标题和摘要单独传递，原始引用由渲染器自动编号。处理全部错误和告警，只有实际审稿和验图通过且获授权，才以同稿、同主题和真实 cover_media_id 调 draft_create，声明 reviewed=true、images_reviewed=true。回读草稿 media_id，不群发。

## 官网

仅用已核实的 odoo_bambooflow MCP。网站 BambooflowTech、域名 bambooflow.tech、blog.blog 3（Odoo生态周报 / Odoo Weekly Insights / Odoo最新動向）。按历史 ID、事件和标题跨栏目查重。

单语 article_export(platform=odoo) 与三语 odoo_multilingual 均明确传 content_type=ecosystem、blog_id=3、theme=bamboo。远端不支持时按文末使用本地导出。若最终结果有错误、create 为空或任何栏目字段不是 3，则停止官网写入，绝不拿案件栏目 6 的导出替代。

| 语言 | 品牌栏 | 点评 |
|---|---|---|
| zh_CN | 竹流科技 BambooFlow Tech · Odoo ERP 生态简报 | 竹流科技点评 |
| en_US | BambooFlow Tech · Odoo ERP Ecosystem Brief | BambooFlow Tech Analysis |
| ja_JP | BambooFlow Tech · Odoo ERP エコシステムレポート | BambooFlow Tech の見解 |

中文与微信审定主稿一致，移除微信专属互动语；英日完整翻译，正文的来源链接直接可点击，不另列文末参考资料；逐段核对事实、日期、币种、版本、评级、表格、链接和图片 alt。英日关于段只用 BambooFlow Tech。检查空翻译回退，不能把正常日文汉字当中文。

1. 获授权后创建唯一英文底稿，is_published=false，回查 ID、语言和 blog_id。设置匿名可访问的自有封面，仅合并 cover_properties 的 background-image；不能用微信防盗链，正文不重复首图。
2. 英文结构确定后，用 ai_tool_get_field_translations 分别读取 name、content，再用 ai_tool_update_field_translations 在同 ID 写中日差异。HTML 逐词条保留 source，不以整篇覆盖；每次回读核实。
3. 只有明确获准公开且审核通过时，限定本任务 ID、blog_id=3、is_published=false，仅将 is_published 改为 true。回读状态，匿名测试三语列表和详情、手机和桌面排版，确认图片解码、标题、链接及表格。HTTP 200 不等于验收通过。
4. 两端独立恢复。超时先回查，不覆盖人工修改，不重复建稿。登记回执与三语 URL，未完成检查标待核验。

## 隔日稿放行（两端共用）

将标题以单独一行 # 标题置于归档主稿，运行 node skills/salesintel-ecosystem-editor/check.mjs 主稿.md（从 wechat-mcp 根目录执行）；发送给渲染器时去掉首行。检查失败先改稿，不得切回短讯。逐条人工对照原文、日期、真实状态、技术标题、具体测试和报价边界；自动检查不证明事实。微信预览超限先压缩重复说明、合并短段、缩短表格用语，不删栏目、不拆期。移除 favicon、跟踪参数、复制控件、重复引用和嵌套链接。

微信与官网中文从同一份通过检查的正文生成。逐语言比对八节顺序、事件编号、技术名、状态、来源集合、表格行数、行动及进度；英日不能缩成摘要。发现缺项先纠正再写入，重试沿用原期号。

三语预检：在 wechat-mcp 根目录运行 node scripts/eco-export.mjs 三语稿.json > 官网包.json。输入对象的 en_US、zh_CN、ja_JP 各含 title 和 markdown（不含一级标题）；各语言均保留 Vol.、P0/P1/P2、来源链接及表格结构。以退出码为准，失败不使用输出。远端不支持生态栏目参数时，直接使用此本地同版渲染器生成的栏目 3 草稿包，仍经官网 MCP 核查与写入；不能使用旧远端默认栏目。若本地依赖也缺失或校验不通过则保留待处理。

## 两张速读图

八节主稿保持纯 Markdown，不手绘、不翻译图表。第一节开头按第二、三节连续编号的条目统计技术事项，第八节开头按行动行统计 P0/P1/P2（含已完成，不是完成率）。各图不足两项自动省略。条长表示约占比，右侧为准确项数。用图代替重复的数量描述，保留结论、日期、来源和验收条件。

- 微信：主稿过检后从 wechat-mcp 根目录运行 node skills/salesintel-ecosystem-editor/charts.mjs 主稿.md > 微信图表稿.md，移除首行标题后用该输出预览和建稿。超限优先精简重复文字。核对手机换行和图中数字。
- 官网：三语 JSON 传未插图表的正文，统一保留“### 01｜标题”和“- P0｜行动”格式。scripts/eco-export.mjs 自动生成对应语言的图表，使用该导出包写入，勿用未加图的版本替换。回读各语言检查两图计数一致，不能把样稿数字复制到其他期。
