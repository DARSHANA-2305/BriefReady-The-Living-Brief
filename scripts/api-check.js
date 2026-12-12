/**
 * Functional check for the BriefReady answer-sheet API and static serving.
 * Starts server.js on a spare port with an isolated data directory,
 * exercises the client-answer-sheet round trip, then shuts down.
 *
 * Run: node scripts/api-check.js
 */
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const PORT = Number(process.env.CHECK_PORT || 3411);
const BASE = `http://127.0.0.1:${PORT}`;
const dataDir = process.env.CHECK_DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), "briefready-check-"));

const failures = [];
function check(name, condition, detail) {
  if (condition) {
    console.log(`  ok   ${name}`);
  } else {
    failures.push(`${name}${detail ? ` -> ${detail}` : ""}`);
    console.log(`  FAIL ${name}${detail ? ` -> ${detail}` : ""}`);
  }
}

async function waitForReady(deadlineMs = 15000) {
  const started = Date.now();
  while (Date.now() - started < deadlineMs) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return true;
    } catch {
      // server not up yet
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

async function main() {
  const server = spawn(process.execPath, [path.join(__dirname, "..", "server.js")], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: dataDir },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let serverLog = "";
  server.stdout.on("data", (d) => (serverLog += d.toString()));
  server.stderr.on("data", (d) => (serverLog += d.toString()));

  const stop = () => {
    try {
      server.kill("SIGTERM");
    } catch {
      // already gone
    }
  };

  try {
    const ready = await waitForReady();
    check("server starts and answers /api/health", ready, serverLog.trim());
    if (!ready) throw new Error("server did not become ready");

    console.log("\nClient Answer Sheet round trip");
    const createRes = await fetch(`${BASE}/api/briefready?action=create-sheet`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectId: "proj_check_1",
        projectTitle: "Demo Website Rebuild",
        questions: [
          { id: "q1", number: 1, priority: "High", text: "How many pages?", mandatory: true },
          { id: "q2", number: 2, priority: "Medium", text: "Which payment methods?", mandatory: false }
        ]
      })
    });
    check("create-sheet returns 201", createRes.status === 201, `status ${createRes.status}`);
    const created = await createRes.json();
    check("create-sheet returns a token", /^[a-f0-9]{24,64}$/.test(created.token || ""), JSON.stringify(created));
    const token = created.token;

    const sheetRes = await fetch(`${BASE}/api/briefready?action=get-sheet&token=${token}`);
    const sheet = await sheetRes.json();
    check("get-sheet returns 200", sheetRes.status === 200, `status ${sheetRes.status}`);
    check("sheet keeps project title", sheet.projectTitle === "Demo Website Rebuild", sheet.projectTitle);
    check("sheet carries both questions", Array.isArray(sheet.questions) && sheet.questions.length === 2);

    const submitRes = await fetch(`${BASE}/api/briefready?action=submit-answers`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: "sub_check_1",
        projectId: "proj_check_1",
        token,
        submittedAt: "2026-01-01T00:00:00.000Z",
        answers: [{ questionId: "q1", questionText: "How many pages?", answer: "5 pages", mandatory: true }]
      })
    });
    check("submit-answers returns 201", submitRes.status === 201, `status ${submitRes.status}`);

    const subsRes = await fetch(`${BASE}/api/briefready?action=get-submissions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token })
    });
    const subs = await subsRes.json();
    check("get-submissions returns 200", subsRes.status === 200, `status ${subsRes.status}`);
    check(
      "owner receives the client answer",
      Array.isArray(subs.submissions) &&
        subs.submissions.length === 1 &&
        subs.submissions[0].answers[0].answer === "5 pages",
      JSON.stringify(subs)
    );

    console.log("\nValidation and safety");
    const badToken = await fetch(`${BASE}/api/briefready?action=get-sheet&token=deadbeef`);
    check("unknown token returns 404", badToken.status === 404, `status ${badToken.status}`);

    const noQuestions = await fetch(`${BASE}/api/briefready?action=create-sheet`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ questions: [] })
    });
    check("empty question list rejected", noQuestions.status === 400, `status ${noQuestions.status}`);

    const badJson = await fetch(`${BASE}/api/briefready?action=create-sheet`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "not json"
    });
    check("malformed JSON rejected", badJson.status === 400, `status ${badJson.status}`);

    const unknownAction = await fetch(`${BASE}/api/briefready?action=drop-tables`);
    check("unknown action returns 404", unknownAction.status === 404, `status ${unknownAction.status}`);

    const traversal = await fetch(`${BASE}/../../etc/passwd`);
    check("path traversal blocked", traversal.status === 404, `status ${traversal.status}`);

    const dataFile = await fetch(`${BASE}/data/sheets.json`);
    check("data directory not served", dataFile.status === 404, `status ${dataFile.status}`);

    const index = await fetch(`${BASE}/`);
    const html = await index.text();
    check("app shell served", index.status === 200 && html.includes("BriefReady"), `status ${index.status}`);

    const appJs = await fetch(`${BASE}/app.js`);
    check("app.js served as javascript", appJs.status === 200 && (appJs.headers.get("content-type") || "").includes("javascript"));
  } finally {
    stop();
  }

  if (failures.length) {
    console.error(`\n${failures.length} check(s) failed:`);
    failures.forEach((f) => console.error(` - ${f}`));
    process.exit(1);
  }
  console.log(`\nAll API checks passed (data dir: ${dataDir})`);
}

main().catch((err) => {
  console.error("check crashed:", err && err.message);
  process.exit(1);
});
