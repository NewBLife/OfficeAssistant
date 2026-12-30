# 采集、复核与恢复

## 来源分工

先检查工具列表。旧服务没有生态工具时，使用任务独立台账和以下公开原页逐条核查，并标明降级；发布仍须通过各渠道检查；不得调案件接口冒充资讯。历史台账不可用时不自动创建重复稿件。

| 路径 | 检索范围 | 核验要点 |
|---|---|---|
| core / docs / upgrade | odoo/odoo、odoo/documentation、odoo/upgrade-util 默认分支提交 | 用提交日期标明开发进展；不等于功能发版、正式上线或某一版本普遍可用 |
| issues | [官方问题](https://github.com/odoo/odoo/issues)及[PR](https://github.com/odoo/odoo/pulls)，按更新时间分页 | 逐条查正文、目标分支、关联原 PR、标签及合并证据；评论、打标不算实质进展。仅在明确标注时称 Forward Port。关闭不等于合并，合并不等于交付 |
| oca_helpdesk / oca_invoicing | OCA/helpdesk、OCA/account-invoicing 默认分支 | 另查[目录变动](https://www.odoowiki.com/en/news)、对应版本分支及 __manifest__.py。目录仅作观察，记录检测日和仓库链接，不用作发版日期 |
| security | odoo/odoo 已公开 GitHub 安全公告 | 以官方披露、受影响版本及修复范围为准；不复述攻击方法 |
| oca | OCA/OpenUpgrade 默认分支 | 社区迁移进度，不能当成官方承诺 |
| 官网补检 | [博客](https://www.odoo.com/blog)、[文档](https://www.odoo.com/documentation/)、[合作伙伴](https://www.odoo.com/partners)、[定价](https://www.odoo.com/pricing)、[安全](https://www.odoo.com/security) | 另查正式发版、地区、合同适用范围与生效日期。某天看到的价格不是涨价证据 |
| 模块与集成补检 | [Odoo Apps](https://apps.odoo.com/)、[OCA](https://github.com/OCA)、支付、电商、物流、监管机构的正式公告 | 查技术名、版本、依赖、授权与适配范围。仅收与 Odoo 有直接关系的变化 |

每次补查[版本说明](https://www.odoo.com/page/release-notes)、[伙伴计划](https://www.odoo.com/become-a-partner)、[镜像构建](https://hub.docker.com/_/odoo)及表中官网和集成公告。旧版未支持的来源单独用公开原页补查，不能让一个未知来源阻断其余查询，不只看代码。用英文检索通用变化，并按涉及国家或地区的当地语言补查财税、银行、支付和监管原始公告；不预设优先国家。论坛和搜索摘要只用于发现原页。

## 工具调用

1. 固定本次截止 T（带时区，不能晚于当前时间）。ecosystem_search 传 sources=["issues","oca_helpdesk","oca_invoicing","core","docs","upgrade","oca","security","odoo_blog","odoo_apps"]、until=T。首次七天，随后从各路成功时间减 12 小时开始，即使中断超过七天也补齐。已有未完窗口先续旧窗口，再查至 T。原始日期转北京时间展示。odoo_blog、odoo_apps 只返回首屏发现链接（最多 20 条），不是增量全量证明；对 links 逐条核验，受限时转人工公开检索，不绕过限制。
2. 逐条阅读原始链接。用 ecosystem_history 按 event_id 或 day 查询，offset/limit 翻页，另查此前官网及微信稿。按公告号、GHSA/CVE、仓库记录、模块版本、规范 URL，再按事件主体、版本和变化交叉比对；相同事件多语言或多篇提交只选一个权威主来源，其他证据写入 evidence。旧闻只在出现实质进展时记录 change，写明此前与新增。
3. 持久化采集时，对每个有 fingerprint 的来源逐页调用 ecosystem_record，所有参数放在 entry 内。示例（替换示例字段）：
   - entry.action=page，source、until、fingerprint 原样取该页返回值；reviews 每条含 event_id、decision（include 或 skip）、evidence（公开证据位置和判断理由），实质更新另填 change。空页传空数组。服务端复取比对，失败重新检索，不盲传旧页。
   - next_page 非空时以同一 until 再调该来源的 search，直到 complete=true。中断保留断点；403、限流、超时和页面变化不等于没有资讯。只读预览不推进分页，注明只看首屏。
4. 网页补检：ecosystem_verify 传 url，仅支持允许的 HTTPS 原页。核对返回的标题、日期与实际正文；verified 只证明存在唯一发布日期元数据，不代表已核实事件内容。日期缺失、冲突或无法核实则排除。只有日期时不编造时区或小时；边界日期不确定时暂缓。仅收窗口内信息；不足时可补最近七天未报道的重要内容，明确原始日期。不得将普通维护时间当成事件。用 entry.action=web、url、review（同上，event_id 取返回值）；实质更新另传 updated_at 和 review.change。无可核验元数据的线索仅待复查，网页补检不推进 API 断点。
5. 留存选稿：用 ecosystem_history 分页找 issue 为空的已核验事件，过滤已被新版本取代的记录。确认本期可成稿后 entry.action=reserve、day=北京时间执行日 YYYY-MM-DD、revisions=所选修订编号数组。重试沿用原 day 和原集合。同日不同集合或不同期重复占用会被拒绝。
6. 先查当日 history 的 receipts 和实际平台，确认回读后用 entry.action=receipt、day、channel=wechat 或 odoo、ref=草稿 media_id 或官网文章 ID 字符串登记。超时必须先查平台，回执冲突停止覆盖。稿件、图片、三语包和各语言 URL 保存在独立的 .salesintel-ecosystem/YYYY-MM-DD/，不要存令牌、私人资料或临时授权链接。
