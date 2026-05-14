# Codex Usage Meter

一个本地 Codex 使用统计面板，用 `~/.codex/sessions` 里的 rollout JSONL 读取 token usage，并换算为 API 等效美元成本和 Codex credits。

## 运行

```powershell
npm start
```

然后打开：

```text
http://127.0.0.1:3987
```

CLI 输出完整 JSON：

```powershell
npm run scan
```

## 备份历史

这两个脚本默认只备份和同步历史相关数据，不会删除原始记录：

- `sessions\`
- `archived_sessions\`（如果存在）
- `session_index.jsonl`（如果存在）

本地备份：

```bat
backup-codex.bat
```

默认会把快照放到：

```text
D:\AIZTBJ\codex-usage-meter\backups\codex-history
```

目录结构大致会是：

```text
backups\codex-history\
  latest\
  snapshots\
    snapshot-2026-05-12_092317\
```

也可以自己指定目标目录：

```bat
backup-codex.bat D:\MyBackups\CodexHistory
```

同步到本机已经 clone 下来的私有 Git 仓库：

```bat
sync-codex-backup-to-git.bat D:\PrivateRepos\my-codex-backup
```

同步后，私有仓库根目录会直接生成：

```text
latest\
snapshots\
```

如果想顺手创建本地 commit：

```bat
sync-codex-backup-to-git.bat D:\PrivateRepos\my-codex-backup --commit
```

然后进仓库目录执行：

```bat
git push
```

## 统计口径

- 主数据源是 `~/.codex/sessions/**/*.jsonl`。
- 只读取 `event_msg` / `token_count` 里的 `last_token_usage`。
- 同一次请求可能出现多条相同 `total_token_usage`，程序会按 session 去重。
- `cached_input_tokens` 是 `input_tokens` 的子集，成本计算使用：

```text
(input - cached) * input_rate + cached * cached_rate + output * output_rate
```

`reasoning_output_tokens` 已包含在 `output_tokens` 里，不会重复计费。

## 价格来源

价格快照日期：2026-05-07。

- API 美元价格来自 [OpenAI API Pricing](https://openai.com/api/pricing/) 和 [GPT-5.3-Codex model docs](https://developers.openai.com/api/docs/models/gpt-5.3-codex)。
- Codex credits 来自 [Codex rate card](https://help.openai.com/en/articles/20001106-codex-rate-card)。

如果价格变了，改 `data/pricing.json` 后刷新页面即可。

## 云端数据

目前程序不登录账号，也不上传数据。若云端或其他工具能导出 Codex rollout JSONL，可以在页面的“导入”页直接选择文件夹或文件进行本地解析。
