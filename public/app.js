const state = {
  data: null,
  imported: null,
  range: "all",
  activePanel: "overview",
  autoTimer: null,
  backupSyncing: false
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

const backupStorageKey = "codexUsageBackupRepoPath";
const backupSyncedDayKey = "codexUsageBackupSyncedDay";
const backupPromptDismissedDayKey = "codexUsageBackupPromptDismissedDay";
const backupLastSyncInfoKey = "codexUsageBackupLastSyncInfo";
const defaultBackupRepo = "D:\\PrivateRepos\\codex-history-backup";

const numberFormatter = new Intl.NumberFormat("zh-CN");
const compactFormatter = new Intl.NumberFormat("zh-CN", {
  notation: "compact",
  maximumFractionDigits: 1
});
const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 4,
  maximumFractionDigits: 4
});

function formatNumber(value) {
  return numberFormatter.format(Math.round(Number(value) || 0));
}

function formatCompact(value) {
  return compactFormatter.format(Number(value) || 0);
}

function formatCurrency(value) {
  return currencyFormatter.format(Number(value) || 0);
}

function formatCredits(value) {
  return `${numberFormatter.format(Number(value || 0).toFixed(2))}`;
}

function formatDate(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "-";
  return date.toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function backupRepoPath() {
  return localStorage.getItem(backupStorageKey) || defaultBackupRepo;
}

function setBackupRepoPath(value) {
  localStorage.setItem(backupStorageKey, value);
}

function markBackupSyncedToday() {
  localStorage.setItem(backupSyncedDayKey, todayKey());
}

function markBackupPromptDismissedToday() {
  localStorage.setItem(backupPromptDismissedDayKey, todayKey());
}

function shouldPromptForBackup() {
  return localStorage.getItem(backupSyncedDayKey) !== todayKey() && localStorage.getItem(backupPromptDismissedDayKey) !== todayKey();
}

function readLastSyncInfo() {
  try {
    return JSON.parse(localStorage.getItem(backupLastSyncInfoKey) || "null");
  } catch {
    return null;
  }
}

function writeLastSyncInfo(info) {
  localStorage.setItem(backupLastSyncInfoKey, JSON.stringify(info));
}

function dateRangeParams() {
  const now = new Date();
  if (state.range === "all") return {};

  const start = new Date(now);
  if (state.range === "5h") {
    start.setHours(start.getHours() - 5);
  }
  if (state.range === "today") {
    start.setHours(0, 0, 0, 0);
  }
  if (state.range === "7d") {
    start.setDate(start.getDate() - 7);
  }
  if (state.range === "30d") {
    start.setDate(start.getDate() - 30);
  }

  return {
    from: start.toISOString(),
    until: now.toISOString()
  };
}

function usageDetail(usage) {
  return `
    <div class="detail-row"><span>Input</span><strong>${formatCompact(usage.input_tokens)}</strong></div>
    <div class="detail-row"><span>Output</span><strong>${formatCompact(usage.output_tokens)}</strong></div>
  `;
}

function metricCard({ title, value, icon, tone, detail }) {
  return `
    <article class="metric-card">
      <div class="metric-head">
        <span class="metric-title">${title}</span>
        <span class="metric-icon ${tone}">${icon}</span>
      </div>
      <div class="metric-value">${value}</div>
      ${detail ? `<div class="metric-detail">${detail}</div>` : ""}
    </article>
  `;
}

function quotaCard({ title, value, icon, tone, detail }) {
  return `
    <article class="quota-card">
      <div class="quota-topline">
        <span class="quota-title">${title}</span>
        <span class="metric-icon ${tone}">${icon}</span>
      </div>
      <div class="quota-value">${value}</div>
      <div class="metric-detail">${detail}</div>
    </article>
  `;
}

function renderQuota(data) {
  const quota = data.quota;
  if (!quota) {
    $("#quotaGrid").innerHTML = "";
    $("#quotaNote").textContent = "";
    return;
  }

  const windowTotals = quota.windowTotals;
  const projection = quota.projection;
  $("#quotaGrid").innerHTML = [
    quotaCard({
      title: "5 小时配额",
      value: `${quota.primary.usedPercent}%`,
      icon: "5H",
      tone: "blue",
      detail: `
        <div class="detail-row"><span>剩余</span><strong>${quota.primary.remainingPercent}%</strong></div>
        <div class="detail-row"><span>重置</span><strong>${formatDate(quota.primary.resetsAtIso)}</strong></div>
      `
    }),
    quotaCard({
      title: "最近 5 小时本地统计",
      value: formatCurrency(windowTotals.costUsd),
      icon: "$",
      tone: "green",
      detail: `
        <div class="detail-row"><span>Credits</span><strong>${formatCredits(windowTotals.codexCredits)}</strong></div>
        <div class="detail-row"><span>请求</span><strong>${formatNumber(windowTotals.requestCount)}</strong></div>
      `
    }),
    quotaCard({
      title: "耗尽推算",
      value: projection ? formatCurrency(projection.fullWindowCostUsd) : "-",
      icon: "∑",
      tone: "violet",
      detail: projection
        ? `
            <div class="detail-row"><span>满额 Credits</span><strong>${formatCredits(projection.fullWindowCredits)}</strong></div>
            <div class="detail-row"><span>还可折算</span><strong>${formatCurrency(projection.remainingCostUsd)}</strong></div>
          `
        : `
            <div class="detail-row"><span>满额 Credits</span><strong>-</strong></div>
            <div class="detail-row"><span>还可折算</span><strong>-</strong></div>
          `
    })
  ].join("");

  $("#quotaNote").textContent = `${quota.note} 周窗口已用 ${quota.secondary.usedPercent}%，重置 ${formatDate(quota.secondary.resetsAtIso)}。`;
}

function renderMetrics(data) {
  const totals = data.totals;
  const usage = totals.usage;
  $("#metricGrid").innerHTML = [
    metricCard({
      title: "总请求数",
      value: formatNumber(totals.requestCount),
      icon: "N",
      tone: "blue",
      detail: `<div class="detail-row"><span>会话</span><strong>${formatNumber(totals.sessionCount)}</strong></div>`
    }),
    metricCard({
      title: "API 等效成本",
      value: formatCurrency(totals.costUsd),
      icon: "$",
      tone: "green",
      detail: `<div class="detail-row"><span>Codex credits</span><strong>${formatCredits(totals.codexCredits)}</strong></div>`
    }),
    metricCard({
      title: "总 Token 数",
      value: formatNumber(usage.total_tokens),
      icon: "T",
      tone: "violet",
      detail: usageDetail(usage)
    }),
    metricCard({
      title: "缓存 Token",
      value: formatNumber(usage.cached_input_tokens),
      icon: "C",
      tone: "orange",
      detail: `<div class="detail-row"><span>非缓存 Input</span><strong>${formatCompact(Math.max(0, usage.input_tokens - usage.cached_input_tokens))}</strong></div>`
    })
  ].join("");
}

function renderModelTable(data) {
  $("#modelCount").textContent = `${data.byModel.length} 个模型`;
  $("#modelTable").innerHTML =
    data.byModel
      .map(
        (row) => `
          <tr>
            <td><span class="model-chip">${row.label || row.model}</span></td>
            <td class="numeric">${formatNumber(row.requestCount)}</td>
            <td class="numeric">${formatCompact(row.usage.total_tokens)}</td>
            <td class="numeric">${formatCompact(row.usage.cached_input_tokens)}</td>
            <td class="numeric">${row.pricingKnown ? formatCurrency(row.costUsd) : "未定价"}</td>
            <td class="numeric">${row.pricingKnown ? formatCredits(row.codexCredits) : "未定价"}</td>
          </tr>
        `
      )
      .join("") || `<tr><td class="empty-state" colspan="6">没有 token_count 记录</td></tr>`;
}

function renderChart(data) {
  const days = data.byDay.slice(-14);
  $("#dayCount").textContent = days.length ? `${days.length} 天` : "";
  if (!days.length) {
    $("#dailyChart").innerHTML = `<div class="empty-state">没有趋势数据</div>`;
    return;
  }

  const maxTokens = Math.max(...days.map((day) => day.usage.total_tokens), 1);
  $("#dailyChart").innerHTML = days
    .map((day) => {
      const height = Math.max(4, Math.round((day.usage.total_tokens / maxTokens) * 230));
      return `
        <div class="bar-group" title="${day.date} · ${formatNumber(day.usage.total_tokens)} tokens">
          <div class="bar" style="height:${height}px"></div>
          <div class="bar-label">${day.date.slice(5)}</div>
        </div>
      `;
    })
    .join("");
}

function sessionMatches(session, term) {
  if (!term) return true;
  const haystack = [session.title, session.model, session.cwd, session.filePath].join(" ").toLowerCase();
  return haystack.includes(term.toLowerCase());
}

function renderSessions(data) {
  const term = $("#sessionFilter").value.trim();
  const sessions = data.sessions.filter((session) => sessionMatches(session, term));
  $("#sessionTable").innerHTML =
    sessions
      .map(
        (session) => `
          <tr>
            <td>
              <div class="session-title" title="${escapeHtml(session.title)}">${escapeHtml(session.title)}</div>
              <div class="session-path" title="${escapeHtml(session.cwd || session.filePath)}">${escapeHtml(session.cwd || session.filePath)}</div>
            </td>
            <td><span class="model-chip">${escapeHtml(session.model)}</span></td>
            <td class="numeric">${formatNumber(session.requestCount)}</td>
            <td class="numeric">${formatCompact(session.usage.total_tokens)}</td>
            <td class="numeric">${formatCompact(session.usage.cached_input_tokens)}</td>
            <td class="numeric">${formatCompact(session.usage.output_tokens)}</td>
            <td class="numeric">${session.pricingKnown ? formatCurrency(session.costUsd) : "未定价"}</td>
            <td class="numeric">${formatDate(session.updatedAt)}</td>
          </tr>
        `
      )
      .join("") || `<tr><td class="empty-state" colspan="8">没有匹配会话</td></tr>`;
}

function renderPricing(data) {
  $("#priceDate").textContent = data.pricing.updatedAt;
  $("#priceGrid").innerHTML = Object.entries(data.pricing.apiUsd)
    .map(([model, api]) => {
      const credits = data.pricing.codexCredits[model];
      return `
        <article class="price-card">
          <h3>${api.label}</h3>
          <div class="price-row"><span>Input</span><strong>${api.input} USD / ${credits?.input ?? "-"} credits</strong></div>
          <div class="price-row"><span>Cached</span><strong>${api.cachedInput} USD / ${credits?.cachedInput ?? "-"} credits</strong></div>
          <div class="price-row"><span>Output</span><strong>${api.output} USD / ${credits?.output ?? "-"} credits</strong></div>
        </article>
      `;
    })
    .join("");
}

function render(data = state.data) {
  if (!data) return;
  renderQuota(data);
  renderMetrics(data);
  renderModelTable(data);
  renderChart(data);
  renderSessions(data);
  renderPricing(data);
}

async function loadUsage() {
  const statusLine = $("#statusLine");
  statusLine.textContent = "正在读取本机数据...";

  const params = new URLSearchParams();
  const codexHome = $("#codexHomeInput").value.trim();
  if (codexHome) params.set("codexHome", codexHome);
  const range = dateRangeParams();
  if (range.from) params.set("from", range.from);
  if (range.until) params.set("until", range.until);

  const response = await fetch(`/api/usage?${params.toString()}`);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "读取失败");

  state.data = data;
  if (!$("#codexHomeInput").value) {
    $("#codexHomeInput").value = data.metadata.codexHome;
  }

  const warning = data.metadata.warnings?.[0] ? ` · ${data.metadata.warnings[0]}` : "";
  statusLine.textContent = `已更新 ${formatDate(data.metadata.generatedAt)} · ${data.metadata.sessionsRoot}${warning}`;
  render(data);
}

function setPanel(panelName) {
  state.activePanel = panelName;
  $$(".tab").forEach((tab) => tab.classList.toggle("active", tab.dataset.panel === panelName));
  $$(".panel").forEach((panel) => panel.classList.remove("active"));
  $(`#${panelName}Panel`).classList.add("active");
}

function setRange(range) {
  state.range = range;
  $$(".segment").forEach((segment) => segment.classList.toggle("active", segment.dataset.range === range));
  loadUsage().catch(showError);
}

function setAutoRefresh(enabled) {
  if (state.autoTimer) {
    clearInterval(state.autoTimer);
    state.autoTimer = null;
  }
  if (enabled) {
    state.autoTimer = setInterval(() => loadUsage().catch(showError), 30_000);
  }
}

function showError(error) {
  $("#statusLine").textContent = error.message;
}

function setBackupButtonState(syncing) {
  state.backupSyncing = syncing;
  $("#backupButton").disabled = syncing;
  $("#backupPromptAction").disabled = syncing;
  $("#backupSubmitButton").disabled = syncing;
  $("#backupButton").textContent = syncing ? "同步中..." : "同步备份";
  $("#backupPromptAction").textContent = syncing ? "同步中..." : "立即同步";
  $("#backupSubmitButton").textContent = syncing ? "同步中..." : "开始同步";
}

function closeBackupDialog() {
  const dialog = $("#backupDialog");
  if (dialog.open) dialog.close();
}

function openBackupDialog() {
  $("#backupRepoInput").value = backupRepoPath();
  $("#backupDialog").showModal();
}

function updateBackupPrompt() {
  $("#backupPromptText").textContent =
    localStorage.getItem(backupSyncedDayKey) === todayKey()
      ? "今天已经同步过备份了。"
      : `建议先把本地 Codex 历史同步到 ${backupRepoPath()}。`;
  $("#backupPrompt").classList.toggle("hidden", !shouldPromptForBackup());
}

function renderBackupStatus() {
  const info = readLastSyncInfo();
  if (!info) {
    $("#backupStatusText").textContent = "还没有同步记录";
    $("#backupLastSyncTime").textContent = "-";
    $("#backupLastSyncResult").textContent = "未开始";
    return;
  }

  $("#backupStatusText").textContent = info.message || "最近一次同步已完成";
  $("#backupLastSyncTime").textContent = formatDate(info.syncedAt);
  $("#backupLastSyncResult").textContent = info.success ? "成功" : "失败";
}

async function triggerBackupSync() {
  if (state.backupSyncing) return;
  const repoPath = $("#backupRepoInput").value.trim() || backupRepoPath();
  setBackupRepoPath(repoPath);
  setBackupButtonState(true);
  $("#statusLine").textContent = `正在同步备份到 ${repoPath} ...`;
  $("#backupStatusText").textContent = `正在同步到 ${repoPath} ...`;
  $("#backupLastSyncResult").textContent = "进行中";

  try {
    const response = await fetch("/api/backup/sync", {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({ repoPath })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "同步失败");

    markBackupSyncedToday();
    writeLastSyncInfo({
      success: true,
      syncedAt: data.syncedAt,
      repoPath,
      message: `已同步到 ${data.repoPath}`
    });
    updateBackupPrompt();
    renderBackupStatus();
    closeBackupDialog();
    $("#statusLine").textContent = `备份已同步 ${formatDate(data.syncedAt)} · ${data.repoPath}`;
  } catch (error) {
    writeLastSyncInfo({
      success: false,
      syncedAt: new Date().toISOString(),
      repoPath,
      message: error.message
    });
    renderBackupStatus();
    showError(error);
  } finally {
    setBackupButtonState(false);
  }
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function blankUsage() {
  return {
    input_tokens: 0,
    cached_input_tokens: 0,
    output_tokens: 0,
    reasoning_output_tokens: 0,
    total_tokens: 0
  };
}

function normalizeUsage(raw = {}) {
  const usage = blankUsage();
  for (const key of Object.keys(usage)) {
    usage[key] = Math.max(0, Number(raw[key]) || 0);
  }
  if (!usage.total_tokens) usage.total_tokens = usage.input_tokens + usage.output_tokens;
  return usage;
}

function addUsage(target, raw) {
  const usage = normalizeUsage(raw);
  for (const key of Object.keys(target)) target[key] += usage[key];
  return target;
}

function signature(usage) {
  const u = normalizeUsage(usage);
  return [u.input_tokens, u.cached_input_tokens, u.output_tokens, u.reasoning_output_tokens, u.total_tokens].join("|");
}

function normalizeModel(model) {
  const lower = String(model || "unknown").toLowerCase();
  if (lower.includes("gpt-5.5")) return "gpt-5.5";
  if (lower.includes("gpt-5.4-mini") || lower.includes("gpt-5.4 mini")) return "gpt-5.4-mini";
  if (lower.includes("gpt-5.4")) return "gpt-5.4";
  if (lower.includes("gpt-5.3-codex")) return "gpt-5.3-codex";
  if (lower.includes("gpt-5.2")) return "gpt-5.2";
  return lower || "unknown";
}

function calculateBrowserCost(usage, model, table) {
  const rate = table[normalizeModel(model)];
  if (!rate) return { amount: 0, known: false };
  const normalized = normalizeUsage(usage);
  const cached = Math.min(normalized.cached_input_tokens, normalized.input_tokens);
  const uncached = Math.max(0, normalized.input_tokens - cached);
  return {
    amount: (uncached * rate.input + cached * rate.cachedInput + normalized.output_tokens * rate.output) / 1_000_000,
    known: true
  };
}

function parseImportedText(name, text, pricing) {
  let currentModel = "unknown";
  const seenTotals = new Set();
  const row = {
    fileName: name,
    requestCount: 0,
    usage: blankUsage(),
    costUsd: 0,
    codexCredits: 0,
    pricingKnown: true
  };

  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let item;
    try {
      item = JSON.parse(line);
    } catch {
      continue;
    }

    const payload = item.payload || {};
    if (item.type === "turn_context" || item.type === "session_meta") {
      currentModel = normalizeModel(payload.model || payload.collaboration_mode?.settings?.model || currentModel);
    }

    if (item.type === "event_msg" && payload.type === "token_count" && payload.info?.last_token_usage) {
      const total = normalizeUsage(payload.info.total_token_usage || payload.info.last_token_usage);
      const sig = signature(total);
      if (seenTotals.has(sig)) continue;
      seenTotals.add(sig);

      const usage = normalizeUsage(payload.info.last_token_usage);
      const apiCost = calculateBrowserCost(usage, currentModel, pricing.apiUsd);
      const credits = calculateBrowserCost(usage, currentModel, pricing.codexCredits);
      row.requestCount += 1;
      addUsage(row.usage, usage);
      row.costUsd += apiCost.amount;
      row.codexCredits += credits.amount;
      row.pricingKnown = row.pricingKnown && apiCost.known && credits.known;
    }
  }

  return row;
}

async function handleImport(event) {
  const files = [...event.target.files].filter((file) => /\.(jsonl|json)$/i.test(file.name));
  const pricing = state.data?.pricing;
  if (!pricing) return;

  const rows = [];
  for (const file of files) {
    const text = await file.text();
    rows.push(parseImportedText(file.webkitRelativePath || file.name, text, pricing));
  }

  $("#importTable").innerHTML =
    rows
      .filter((row) => row.requestCount || row.usage.total_tokens)
      .map(
        (row) => `
          <tr>
            <td>${escapeHtml(row.fileName)}</td>
            <td class="numeric">${formatNumber(row.requestCount)}</td>
            <td class="numeric">${formatCompact(row.usage.total_tokens)}</td>
            <td class="numeric">${row.pricingKnown ? formatCurrency(row.costUsd) : "未定价"}</td>
            <td class="numeric">${row.pricingKnown ? formatCredits(row.codexCredits) : "未定价"}</td>
          </tr>
        `
      )
      .join("") || `<tr><td class="empty-state" colspan="5">没有找到 token_count 记录</td></tr>`;
}

function exportCsv() {
  const params = new URLSearchParams();
  const codexHome = $("#codexHomeInput").value.trim();
  if (codexHome) params.set("codexHome", codexHome);
  const range = dateRangeParams();
  if (range.from) params.set("from", range.from);
  if (range.until) params.set("until", range.until);
  window.location.href = `/api/export.csv?${params.toString()}`;
}

function bindEvents() {
  $("#backupButton").addEventListener("click", openBackupDialog);
  $("#backupForm").addEventListener("submit", (event) => {
    event.preventDefault();
    triggerBackupSync();
  });
  $("#backupDismissButton").addEventListener("click", () => {
    markBackupPromptDismissedToday();
    updateBackupPrompt();
  });
  $("#backupPromptAction").addEventListener("click", openBackupDialog);
  $("#backupCloseButton").addEventListener("click", (event) => {
    event.preventDefault();
    closeBackupDialog();
  });
  $("#refreshButton").addEventListener("click", () => loadUsage().catch(showError));
  $("#exportButton").addEventListener("click", exportCsv);
  $("#sessionFilter").addEventListener("input", () => renderSessions(state.data));
  $("#codexHomeInput").addEventListener("change", () => loadUsage().catch(showError));
  $("#autoRefreshInput").addEventListener("change", (event) => setAutoRefresh(event.target.checked));
  $("#importInput").addEventListener("change", handleImport);
  $("#importFolderInput").addEventListener("change", handleImport);
  $$(".tab").forEach((tab) => tab.addEventListener("click", () => setPanel(tab.dataset.panel)));
  $$(".segment").forEach((segment) => segment.addEventListener("click", () => setRange(segment.dataset.range)));
}

bindEvents();
$("#backupRepoInput").value = backupRepoPath();
updateBackupPrompt();
renderBackupStatus();
loadUsage().catch(showError);
