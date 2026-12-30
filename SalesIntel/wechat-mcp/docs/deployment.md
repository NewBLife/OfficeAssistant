# SalesIntel MCP · Ubuntu 部署手册

本手册用于首次安装。已有系统级服务或需要从旧用户级服务迁移，请用[更新手册](update.md)。标准部署路径为 `/opt/salesintel`，系统级单元为 `salesintel.service`，进程由专用账号 `salesintel` 运行。日常用 `sudo service salesintel …` 管理，不依赖登录会话。以下命令以具备 sudo 权限的账号执行；已是 root 可省略 sudo。

## 1. 上传并暂存安装

建议使用 Node.js 22.13+，邮件发送台账需要这个版本或更新版本。Node 和 npm 须在服务器可用，且不能仅装在其他账号的私有目录。上传部署包到服务器家目录，然后在同一个 shell 执行：

```sh
node --version
npm --version
umask 077
stage=$(mktemp -d "$HOME/salesintel-stage.XXXXXX")
tar -xzf "$HOME/salesintel-0.5.0.tar.gz" -C "$stage"
(cd "$stage" && sh install.sh)
```

安装脚本会用锁文件安装依赖并运行测试。测试失败，不要继续上线。如需从源码重新打包，见[更新手册](update.md#1-准备新部署包)。

## 2. 编辑服务器配置

执行 `nano "$stage/.env"`。HTTPS 入口需要设置 `MCP_BEARER_TOKEN`，可用 `openssl rand -hex 32` 生成。公众号 AppID、AppSecret按业务需要填写；配置微信白名单时使用服务器出口 IP。不要把服务端邮箱凭据写到客户端。Upwork 仅在 Codex 客户端连接官方 MCP，升级时移除旧服务环境中的 Upwork 配置。

以下示例中，`research` 只收信，`editor` 只发信。未配置或配置不完整的一侧不会启用，不影响另一侧。完全不使用邮件时可省略所有邮件配置。

```dotenv
MAIL_ACCOUNTS=research,editor

MAIL_RESEARCH_INBOUND_PROTOCOL=imap
MAIL_RESEARCH_INBOUND_HOST=imap.example.com
MAIL_RESEARCH_INBOUND_PORT=993
MAIL_RESEARCH_INBOUND_USER=research@example.com
MAIL_RESEARCH_INBOUND_PASSWORD='replace-with-app-password'
MAIL_RESEARCH_IMAP_FOLDER=INBOX

MAIL_EDITOR_SMTP_HOST=smtp.example.com
MAIL_EDITOR_SMTP_TLS=starttls
MAIL_EDITOR_SMTP_PORT=587
MAIL_EDITOR_SMTP_USER=editor@example.com
MAIL_EDITOR_SMTP_PASSWORD='replace-with-app-password'
MAIL_EDITOR_SMTP_FROM=editor@example.com
```

- POP3 使用 `INBOUND_PROTOCOL=pop3`，换成服务商的 POP3 主机与端口（通常 995），不填 IMAP 目录。
- SMTP 若使用隐式 TLS，则设 `SMTP_TLS=implicit`（通常 465）。端口及应用密码以服务商要求为准。
- 如需把回复和退信归因到 `editor` 的发送记录，应给同一个别名补配能收到这些邮件的收件箱。

## 3. 安装为系统级 service

下面仅用于首次安装；若目标目录或系统级单元已存在，请改用更新手册，不要覆盖。确保安装步骤与暂存步骤在同一个 shell，或手动把 `stage` 设为实际绝对路径。

```sh
(
  set -eu
  test -x "$stage/run.sh"
  sudo test ! -e /opt/salesintel
  sudo test ! -e /etc/systemd/system/salesintel.service
  id salesintel >/dev/null 2>&1 ||
    sudo useradd --system --user-group --home-dir /opt/salesintel --shell /usr/sbin/nologin salesintel
  sudo install -d -m 750 -o root -g salesintel /opt/salesintel
  sudo cp -Rp "$stage/." /opt/salesintel/
  sudo chown -R root:salesintel /opt/salesintel
  sudo find /opt/salesintel \
    \( -path /opt/salesintel/.env -o -path /opt/salesintel/state \) -prune -o \
    -type d -exec chmod g+rx {} +
  sudo find /opt/salesintel \
    \( -path /opt/salesintel/.env -o -path /opt/salesintel/state \) -prune -o \
    -type f -exec chmod g+r {} +
  sudo chmod 750 /opt/salesintel/run.sh
  sudo install -m 600 -o salesintel -g salesintel "$stage/.env" /opt/salesintel/.env
  sudo install -d -m 700 -o salesintel -g salesintel /opt/salesintel/state
  sudo chown -R salesintel:salesintel /opt/salesintel/state
  sudo -u salesintel test -r /opt/salesintel/server.mjs
  sudo install -m 644 "$stage/salesintel-system.service" /etc/systemd/system/salesintel.service
  sudo systemctl daemon-reload
  sudo systemctl enable salesintel.service
  sudo service salesintel start
  sudo service salesintel status
)
```

源码和依赖由 root 管理、服务组可读；运行账号只需写入状态目录。不要递归放宽整个安装目录的权限。

## 4. 连接与验收

服务只监听本机，默认端口 8787。将部署包中的 Caddy 示例合并到服务器配置，替换域名，验证后重载 Caddy；如更改端口，同步修改反代目标。保留请求的 Authorization 头。不公开 8787，也不要记录授权头。客户端用包内 Codex 配置示例，使用 HTTPS 域名，将 MCP 令牌通过环境变量 `SALESINTEL_MCP_TOKEN` 注入客户端，而不是写入 TOML。

- 执行 `curl -sS -o /dev/null -w '%{http_code}\n' -X POST http://127.0.0.1:8787/mcp`，不带认证应得到 401。端口不同则替换 URL。
- 让客户端重连，调用 `article_preview` 验证已认证的旧业务入口。只配置 SMTP 时，应只有邮件预览和发信工具；只配置 IMAP/POP3 时，应有预览、采集、读取和反馈工具，不应出现发信工具。双侧配置完整则显示五个邮件工具。
- 用 `mail_collect` 只读验收收信；用 `mail_preview` 核对发件地址和正文，不会发信。真实投递若需联调，使用指定测试收件人和独立批次。

## 5. 日常管理与排障

```sh
sudo service salesintel start
sudo service salesintel status
sudo service salesintel restart
sudo service salesintel stop
sudo journalctl -u salesintel.service -n 50 --no-pager
```

改账号或邮箱配置时，用 `sudoedit /opt/salesintel/.env`，保存后确认服务账号能读取，再重启。仅修改单元文件时才需要 `sudo systemctl daemon-reload`。若日志出现源码读取 `EACCES`，检查安装目录到源码、依赖的父目录是否允许服务组进入，文件是否允许服务组读取；重新应用第 3 节的两条 find 命令，不要改宽凭据权限。若系统服务找不到 Node，检查服务账号在系统 PATH 上是否可访问 Node。
