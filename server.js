/**
 * BriefReady – The Living Brief
 * Minimal dependency-free server:
 *  - serves the static single-page app
 *  - provides the /api/briefready endpoints used by the Client Answer Sheet
 *    (create-sheet, get-sheet, submit-answers, get-submissions)
 *
 * Storage is a small JSON file so a client on any device can open a shared
 * link and their answers come back to the project owner.
 */
const http = require("node:http");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");

const PORT = Number(process.env.PORT || 3000);
const HOST = "0.0.0.0";
const ROOT = __dirname;
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, "data");
const DATA_FILE = path.join(DATA_DIR, "sheets.json");
const MAX_BODY_BYTES = 256 * 1024;
const MAX_QUESTIONS = 200;
const MAX_ANSWERS = 200;
const TOKEN_RE = /^[a-f0-9]{24,64}$/;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".txt": "text/plain; charset=utf-8"
};

/* ------------------------------------------------------------------ */
/* Storage                                                             */
/* ------------------------------------------------------------------ */
let db = { sheets: {}, submissions: {} };
let writeChain = Promise.resolve();

function loadDb() {
  try {
    const raw = fs.readFileSync(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw);
    db = {
      sheets: parsed && typeof parsed.sheets === "object" && parsed.sheets ? parsed.sheets : {},
      submissions:
        parsed && typeof parsed.submissions === "object" && parsed.submissions
          ? parsed.submissions
          : {}
    };
  } catch {
    db = { sheets: {}, submissions: {} };
  }
}

function persist() {
  const snapshot = JSON.stringify(db);
  writeChain = writeChain
    .then(async () => {
      await fsp.mkdir(DATA_DIR, { recursive: true });
      const tmp = `${DATA_FILE}.${process.pid}.tmp`;
      await fsp.writeFile(tmp, snapshot, "utf8");
      await fsp.rename(tmp, DATA_FILE);
    })
    .catch((err) => {
      console.error("[briefready] persistence error:", err.message);
    });
  return writeChain;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */
function str(value, max) {
  if (value === null || value === undefined) return "";
  return String(value).slice(0, max);
}

function normalizeOptions(options) {
  if (!Array.isArray(options)) return [];
  return options.slice(0, 20).map((o) => str(o, 300));
}

function normalizeQuestions(input) {
  if (!Array.isArray(input)) return [];
  return input.slice(0, MAX_QUESTIONS).map((q, index) => ({
    id: str(q && q.id, 120) || `q_${index + 1}`,
    number: Number.isFinite(Number(q && q.number)) ? Number(q.number) : index + 1,
    category: str(q && q.category, 80),
    priority: str(q && q.priority, 20) || "Medium",
    type: str(q && q.type, 40) || "text",
    originalReq: str(q && q.originalReq, 600),
    text: str(q && q.text, 1200),
    options: normalizeOptions(q && q.options),
    mandatory: Boolean(q && q.mandatory)
  }));
}

function normalizeAnswers(input) {
  if (!Array.isArray(input)) return [];
  return input.slice(0, MAX_ANSWERS).map((a) => ({
    questionId: str(a && a.questionId, 120),
    questionText: str(a && a.questionText, 1200),
    answer: str(a && a.answer, 4000),
    comments: str(a && a.comments, 2000),
    mandatory: Boolean(a && a.mandatory)
  }));
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error("Payload too large"), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (!chunks.length) return resolve({});
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        resolve(parsed && typeof parsed === "object" ? parsed : {});
      } catch {
        reject(Object.assign(new Error("Invalid JSON body"), { statusCode: 400 }));
      }
    });
    req.on("error", (err) => reject(err));
  });
}

/* ------------------------------------------------------------------ */
/* API                                                                 */
/* ------------------------------------------------------------------ */
async function handleApi(req, res, url) {
  const action = url.searchParams.get("action") || "";

  if (action === "create-sheet") {
    if (req.method !== "POST") return sendJson(res, 405, { error: "Use POST" });
    const body = await readJsonBody(req);
    const questions = normalizeQuestions(body.questions);
    if (!questions.length) return sendJson(res, 400, { error: "questions are required" });

    const token = crypto.randomBytes(16).toString("hex");
    db.sheets[token] = {
      token,
      projectId: str(body.projectId, 120),
      projectTitle: str(body.projectTitle, 200) || "Project Clarification",
      questions,
      createdAt: new Date().toISOString()
    };
    db.submissions[token] = db.submissions[token] || [];
    await persist();
    return sendJson(res, 201, { token });
  }

  if (action === "get-sheet") {
    const token = str(url.searchParams.get("token"), 128);
    const sheet = TOKEN_RE.test(token) ? db.sheets[token] : null;
    if (!sheet) return sendJson(res, 404, { error: "Sheet not found" });
    return sendJson(res, 200, {
      token: sheet.token,
      projectId: sheet.projectId,
      projectTitle: sheet.projectTitle,
      questions: sheet.questions
    });
  }

  if (action === "submit-answers") {
    if (req.method !== "POST") return sendJson(res, 405, { error: "Use POST" });
    const body = await readJsonBody(req);
    const token = str(body.token, 128);
    if (!TOKEN_RE.test(token) || !db.sheets[token]) {
      return sendJson(res, 404, { error: "Sheet not found" });
    }
    const submission = {
      id: str(body.id, 120) || crypto.randomUUID(),
      submitted_at: str(body.submittedAt, 40) || new Date().toISOString(),
      answers: normalizeAnswers(body.answers),
      status: "Pending Owner Review"
    };
    db.submissions[token] = db.submissions[token] || [];
    db.submissions[token].push(submission);
    await persist();
    return sendJson(res, 201, { ok: true, id: submission.id });
  }

  if (action === "get-submissions") {
    if (req.method !== "POST") return sendJson(res, 405, { error: "Use POST" });
    const body = await readJsonBody(req);
    const token = str(body.token, 128);
    if (!TOKEN_RE.test(token) || !db.sheets[token]) {
      return sendJson(res, 404, { error: "Sheet not found" });
    }
    return sendJson(res, 200, {
      submissions: (db.submissions[token] || []).map((s) => ({
        id: s.id,
        submitted_at: s.submitted_at,
        answers: s.answers
      }))
    });
  }

  return sendJson(res, 404, { error: "Unknown action" });
}

/* ------------------------------------------------------------------ */
/* Static files                                                        */
/* ------------------------------------------------------------------ */
function resolveStatic(pathname) {
  let rel;
  try {
    rel = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (rel === "/" || rel === "") rel = "/index.html";
  if (rel.includes("\0")) return null;
  const target = path.resolve(ROOT, `.${rel}`);
  if (!target.startsWith(ROOT + path.sep)) return null;
  const segments = path.relative(ROOT, target).split(path.sep);
  if (segments[0] === "data" || segments[0].startsWith(".git")) return null;
  if (segments.some((s) => s.startsWith("."))) return null;
  return target;
}

async function serveStatic(req, res, pathname) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" });
    return res.end();
  }
  const filePath = resolveStatic(pathname);
  if (!filePath) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Not found");
  }
  let stat;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Not found");
  }
  if (stat.isDirectory()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Not found");
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    "Content-Type": MIME[ext] || "application/octet-stream",
    "Content-Length": stat.size,
    "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=300",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin"
  });
  if (req.method === "HEAD") return res.end();
  fs.createReadStream(filePath)
    .on("error", () => res.end())
    .pipe(res);
}

/* ------------------------------------------------------------------ */
/* Server                                                              */
/* ------------------------------------------------------------------ */
loadDb();

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

  if (url.pathname === "/api/briefready") {
    try {
      await handleApi(req, res, url);
    } catch (err) {
      const status = err && err.statusCode ? err.statusCode : 500;
      if (status === 500) console.error("[briefready] api error:", err && err.message);
      sendJson(res, status, { error: status === 500 ? "Internal error" : err.message });
    }
    return;
  }

  if (url.pathname === "/api/health" || url.pathname === "/healthz") {
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    return res.end("ok");
  }

  await serveStatic(req, res, url.pathname);
});

server.listen(PORT, HOST, () => {
  console.log(`BriefReady listening on http://${HOST}:${PORT}`);
});

for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  });
}
