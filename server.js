const fs = require("fs");
const http = require("http");
const path = require("path");
const { spawn } = require("child_process");
const { URL } = require("url");

const { defaultCodexHome, scanCodexUsage } = require("./src/codex-usage");

const rootDir = __dirname;
const publicDir = path.join(rootDir, "public");
const port = Number(process.env.PORT || 3987);
const defaultBackupRepo = "D:\\PrivateRepos\\codex-history-backup";

function jsonResponse(res, statusCode, body) {
  const payload = JSON.stringify(body, null, 2);
  res.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  });
  res.end(payload);
}

function csvEscape(value) {
  const text = String(value ?? "");
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function sessionsToCsv(result) {
  const rows = [
    [
      "title",
      "model",
      "requests",
      "input_tokens",
      "cached_input_tokens",
      "output_tokens",
      "reasoning_output_tokens",
      "total_tokens",
      "api_equivalent_usd",
      "codex_credits",
      "updated_at",
      "cwd",
      "file"
    ]
  ];

  for (const session of result.sessions) {
    rows.push([
      session.title,
      session.model,
      session.requestCount,
      session.usage.input_tokens,
      session.usage.cached_input_tokens,
      session.usage.output_tokens,
      session.usage.reasoning_output_tokens,
      session.usage.total_tokens,
      session.costUsd.toFixed(6),
      session.codexCredits.toFixed(4),
      session.updatedAt,
      session.cwd,
      session.filePath
    ]);
  }

  return rows.map((row) => row.map(csvEscape).join(",")).join("\n");
}

function scanFromRequest(reqUrl) {
  const codexHome = reqUrl.searchParams.get("codexHome") || defaultCodexHome();
  const sessionsRoot = reqUrl.searchParams.get("sessionsRoot") || undefined;
  const from = reqUrl.searchParams.get("from") || undefined;
  const until = reqUrl.searchParams.get("until") || undefined;

  return scanCodexUsage({
    codexHome,
    sessionsRoot,
    from,
    until
  });
}

function serveStatic(res, pathname) {
  const normalized = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.normalize(path.join(publicDir, normalized));
  if (!filePath.startsWith(publicDir)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType =
    ext === ".html"
      ? "text/html; charset=utf-8"
      : ext === ".css"
        ? "text/css; charset=utf-8"
        : ext === ".js"
          ? "text/javascript; charset=utf-8"
          : "application/octet-stream";

  res.writeHead(200, {
    "content-type": contentType,
    "cache-control": "no-store"
  });
  fs.createReadStream(filePath).pipe(res);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      try {
        const text = Buffer.concat(chunks).toString("utf8").trim();
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error("请求体不是有效 JSON"));
      }
    });
    req.on("error", reject);
  });
}

function normalizeRepoPath(input) {
  return String(input || "").trim() || defaultBackupRepo;
}

function ensureGitRepo(repoPath) {
  const resolved = path.resolve(repoPath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`备份仓库目录不存在: ${resolved}`);
  }
  if (!fs.existsSync(path.join(resolved, ".git"))) {
    throw new Error(`不是 Git 仓库: ${resolved}`);
  }
  return resolved;
}

function runCommand(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd || rootDir,
      windowsHide: true
    });

    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve({ stdout, stderr, code });
        return;
      }
      reject(new Error(stderr.trim() || stdout.trim() || `${command} 执行失败`));
    });
  });
}

async function syncBackup(repoPath) {
  const resolvedRepo = ensureGitRepo(repoPath);
  const syncScript = path.join(rootDir, "sync-codex-backup-to-git.bat");
  const syncResult = await runCommand("cmd.exe", ["/c", syncScript, resolvedRepo, "--commit"]);
  const pushResult = await runCommand("git", ["-C", resolvedRepo, "push", "-u", "origin", "main"]);

  return {
    repoPath: resolvedRepo,
    syncedAt: new Date().toISOString(),
    syncOutput: syncResult.stdout.trim(),
    pushOutput: pushResult.stdout.trim()
  };
}

async function handleRequest(req, res) {
  const reqUrl = new URL(req.url, `http://${req.headers.host}`);

  try {
    if (reqUrl.pathname === "/api/usage") {
      jsonResponse(res, 200, scanFromRequest(reqUrl));
      return;
    }

    if (reqUrl.pathname === "/api/backup/sync") {
      if (req.method !== "POST") {
        jsonResponse(res, 405, { error: "Method not allowed" });
        return;
      }
      const body = await readJsonBody(req);
      jsonResponse(res, 200, await syncBackup(normalizeRepoPath(body.repoPath)));
      return;
    }

    if (reqUrl.pathname === "/api/export.csv") {
      const result = scanFromRequest(reqUrl);
      res.writeHead(200, {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": "attachment; filename=\"codex-usage.csv\"",
        "cache-control": "no-store"
      });
      res.end(sessionsToCsv(result));
      return;
    }

    serveStatic(res, reqUrl.pathname);
  } catch (error) {
    jsonResponse(res, 500, {
      error: error.message,
      stack: process.env.NODE_ENV === "production" ? undefined : error.stack
    });
  }
}

function printScan() {
  const result = scanCodexUsage({ codexHome: process.env.CODEX_HOME || defaultCodexHome() });
  console.log(JSON.stringify(result, null, 2));
}

if (process.argv.includes("--scan")) {
  printScan();
} else {
  http.createServer(handleRequest).listen(port, "127.0.0.1", () => {
    console.log(`Codex Usage Meter running at http://127.0.0.1:${port}`);
  });
}
