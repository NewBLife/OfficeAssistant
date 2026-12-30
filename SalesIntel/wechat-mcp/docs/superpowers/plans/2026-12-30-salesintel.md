# SalesIntel MCP Implementation Plan

**Goal:** 先修海外采集，再验证本地台账与双端导出。
**Architecture:** 只读 MCP 提供分路结果，本地事务保存水位，发布端独立复核。
**Tech Stack:** Node.js、Zod、node:test、本地 SQLite。
**Spec:** [设计](../specs/2026-12-30-salesintel-design.md)

## Global Constraints
不改生产、不生成简报、不发布；每页最多 20 条，官网栏目 6。

## Review Focus
无凭据、混合查询失败、过滤后空页、翻译回退、跨日重试。

- [x] test.mjs 注入来源，验证 Odoo 独立筛选和错误隔离；修改 packages/collect/index.mjs 和 adapters/sources，增加分路状态及分页。
- [x] packages/collect/ledger.mjs 用临时数据库验证重叠窗口、失败保留水位和单日选稿。
- [x] packages/render/index.mjs 统一目标，测试两种导出和语言冲突；更新编辑技能及运营说明。
- [x] 运行 npm test，检查 stdio 暴露参数；真实授权、扩源和上线分别验收。
