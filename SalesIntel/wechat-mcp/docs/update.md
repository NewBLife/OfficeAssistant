# SalesIntel MCP · Ubuntu 更新与回滚手册

目标是已有的 `/opt/salesintel` 系统级部署，由 `sudo service salesintel …` 管理。首次部署见[部署手册](deployment.md)。更新不改变域名、反代、端口或令牌；原配置和状态必须随版本迁移。

## 1. 准备新部署包

优先使用已交付的部署包。自行构建时从当前项目源码根目录执行，归档不含实际配置、依赖目录或运行状态：

```sh
tar -czf ../salesintel-mail-update.tar.gz \
  package.json package-lock.json gateway.mjs http.mjs server.mjs \
  adapters packages test test.mjs README.md docs examples skills \
  .env.example install.sh run.sh salesintel.service salesintel-system.service \
  Caddyfile.example codex.example.toml
gzip -t ../salesintel-mail-update.tar.gz
```

将归档上传到 Ubuntu 登录账号的家目录。按[部署手册第 1 节](deployment.md#1-上传并暂存安装)解包到暂存目录，先跑完安装和测试，不停现网。后续在同一个 shell 执行以保留 `stage` 等变量。

## 2. 准备候选目录

以下在服务器执行。把候选目录建立在和现网相同的父目录下，切换时不跨文件系统。当前系统级单元保持不变；正常应用更新不需要重新安装单元。

```sh
live=/opt/salesintel
stamp=$(date +%Y%m%d-%H%M%S)
candidate="/opt/salesintel.next-$stamp"
backup="/opt/salesintel.backup-$stamp"
(
  set -eu
  test -x "$stage/run.sh"
  sudo test -d "$live"
  sudo test ! -e "$candidate"
  sudo test ! -e "$backup"
  sudo install -d -m 750 -o root -g salesintel "$candidate"
  sudo cp -Rp "$stage/." "$candidate/"
  sudo chown -R root:salesintel "$candidate"
  sudo find "$candidate" \
    \( -path "$candidate/.env" -o -path "$candidate/state" \) -prune -o \
    -type d -exec chmod g+rx {} +
  sudo find "$candidate" \
    \( -path "$candidate/.env" -o -path "$candidate/state" \) -prune -o \
    -type f -exec chmod g+r {} +
  sudo chmod 750 "$candidate/run.sh"
  sudo -u salesintel test -r "$candidate/server.mjs"
)
```

确认候选目录准备成功，再进入下一步。

## 3. 停服、迁移和切换

停服前暂停已配置的任务并断开其他使用同一目录的手动实例或 SSH/stdio 实例。停服后迁移旧 `.env` 和整份状态目录，包括已有的邮件发送台账；安装器生成的样例配置不替换现网配置。

```sh
(
  set -eu
  sudo service salesintel stop
  sudo install -m 600 -o salesintel -g salesintel "$live/.env" "$candidate/.env"
  sudo install -d -m 700 -o salesintel -g salesintel "$candidate/state"
  if sudo test -d "$live/state"; then
    sudo cp -Rp "$live/state/." "$candidate/state/"
    sudo chown -R salesintel:salesintel "$candidate/state"
  fi
  sudo mv -T "$live" "$backup"
  if ! sudo mv -T "$candidate" "$live"; then
    sudo mv -T "$backup" "$live"
    sudo service salesintel start
    exit 1
  fi
  sudo service salesintel start
  sudo service salesintel status
)
```

若在换目录前失败，原目录仍在，可用 `sudo service salesintel start` 恢复。换目录后启动失败时按下节回滚，不覆盖备份。旧配置未包含邮件设置时，按[部署手册](deployment.md#2-编辑服务器配置)补齐所需的一侧，再用 `sudo service salesintel restart`。

## 4. 验收与回滚

先看 `sudo service salesintel status` 和 `sudo journalctl -u salesintel.service -n 50 --no-pager`。客户端重连后检查 `article_preview`、`feedback_recent`，再检查启用的邮件工具和只读采集或预览。若未通过，停止新服务，保存失败版本及状态，恢复备份：

若客户端安装了独立的 salesintel-editor 技能副本，用本包的最新版覆盖该副本；仅更新 Ubuntu 服务不会更新客户端技能。

```sh
(
  set -eu
  sudo test -d "$backup"
  failed="/opt/salesintel.failed-$(date +%Y%m%d-%H%M%S)"
  sudo test ! -e "$failed"
  sudo service salesintel stop
  sudo mv -T "$live" "$failed"
  if ! sudo mv -T "$backup" "$live"; then
    sudo mv -T "$failed" "$live"
    exit 1
  fi
  sudo service salesintel start
  sudo service salesintel status
)
```

若新版本已经处理反馈或发信，保留失败版本目录及台账，核对更新期间新增记录。不要用旧台账重发同批邮件。验收成功后按保留策略处理备份，勿将含凭据的目录上传或提交。

## 从旧用户级或手工部署迁移

不要对旧目录直接执行上面的系统级更新脚本。先按部署手册准备新版暂存目录。停止旧实例；若旧服务由用户级 systemd 管理，在**原部署账号的登录会话**里执行 `systemctl --user disable --now salesintel.service`，这是迁移时唯一需要的用户级命令。保留旧目录作为备份，再把旧配置和状态带入暂存目录：

```sh
(
  set -eu
  old="$HOME/salesintel-wechat" # 不在当前账号下时改成旧目录的绝对路径
  install -m 600 "$old/.env" "$stage/.env"
  if [ -d "$old/state" ]; then
    mkdir -p "$stage/state"
    cp -Rp "$old/state/." "$stage/state/"
  fi
)
```

继续执行[部署手册第 3 节](deployment.md#3-安装为系统级-service)。若暂存中已有旧状态，安装目录中的整个状态树应归服务账号所有。迁移失败且需要回到旧实例时，先执行 `sudo service salesintel stop` 并禁用系统级自启，再恢复原启动方式。
