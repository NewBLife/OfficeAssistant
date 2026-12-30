# SalesIntel 生态资讯 P0 Implementation Plan

**Goal:** 隔日资讯与海外案件分离，首跑七天，按路补采，三语同 ID。
**Architecture:** 只读采集与来源复查；显式写工具登记审核、事件版本、期次和双端回执。SQLite 与案件库隔离。
**Tech Stack:** Node 22.13+、Zod、node:sqlite、htmlparser2、curl。
**Spec:** 本轮确认的生态资讯 Skill 方案 P0，保留旧调用默认栏目 6。

## Global Constraints
不实际发布、调度、群发或调用邮箱。生态内容仅栏目 3。预览不写台账。

## Review Focus
来源故障不能推进断点；日期缺失不入库；提交不等于发版；同事件进展可追溯；重试不能覆盖另一端。

- [x] test/ 下新增生态回归测试，覆盖默认、冲突与双导出。
- [x] packages/render/index.mjs 共享栏目映射，错配不生成 create。
- [x] packages/ecosystem/sources.mjs 实现固定源和原页元数据核验。
- [x] packages/ecosystem/ledger.mjs、index.mjs 与 gateway.mjs 注册检索、核验、查询、写入；验证分页、历史与重试。
- [x] skills/salesintel-ecosystem-editor/ 分离采集、编辑、配图、三语审核及恢复；执行验证器、npm test 和公开源只读抽查。
