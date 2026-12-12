# BriefReady – The Living Brief

Turn vague client requests into clear, verified project briefs before you start building.

Core Principle: AI proposes, code verifies.

BriefReady helps freelancers, developers, designers, agencies, and small teams convert unstructured client emails or chat messages into structured project briefs—clearly separating what is Confirmed, Unclear, and Missing without inventing requirements.

## Features (Round 2 Core Edition)

- Requirement Extraction & Classification: Organises requirements across objectives, deliverables, features, constraints, deadlines, responsibilities, content, budget, revisions, acceptance criteria, and hosting.
- Interactive Request Highlighting: Two-panel view linking Confirmed (green), Unclear (amber), and Missing gap indicators directly to extracted requirement cards.
- Code-Based Quote Verification: Checks every extracted Confirmed or Unclear quotation against the exact original text. Unsupported claims are downgraded or rejected, and purely vague terms cannot be marked Confirmed.
- Rule-Based Vague-Term Detector: Flags subjective terms (such as modern, simple, quickly, ASAP, user-friendly, attractive, professional, fast, secure, easy to use) with explanations and clarification questions—plus support for custom terms.
- Decision Checklist: Evaluates 9 core project decisions (pages, features, content owner, deadline, deliverable format, acceptance criteria, budget, revisions, hosting/domain) with custom items and internal review flags.
- Editable Living Brief & PDF Export: Edit every section, keep unresolved items marked "To be confirmed", copy the full brief, or export cleanly to PDF via print.
- Prioritised Client Questions: Automatically generates High, Medium, and Low priority clarification questions from actual Unclear and Missing items.
- Local-First Persistence & Privacy: Projects are saved in browser localStorage (never stored on a server), with JSON export/import and optional email/phone PII redaction.
- Interactive Demo Project: Includes a built-in demonstration project ("Build a modern website quickly.").

## Features (Round 3 Collaborative Edition)

- **Interpretation Forks** — Every vague term gets multiple alternative readings side by side (scope, quality, deadline, and so on). Each fork can be selected, edited, or replaced with a custom interpretation. Selections stay marked **Pending Client Confirmation**, and the original client wording is never overwritten.
- **Client Answer Sheet** — Builds a prioritised clarification form from unclear items, missing gaps, and unresolved forks. Questions can be added, edited, filtered by High/Medium/Low priority, exported to PDF/JSON, and shared as a link. Clients open the link and answer directly; submissions arrive back to the owner as **Pending Owner Review**, and answers only enter the Living Brief after the owner accepts them.
- **Follow-up Diff & Change Tracking** — Paste an updated client message and BriefReady classifies every requirement as Added, Removed, Modified, Conflicting, or Unchanged. Nothing is applied automatically: each change can be approved or rejected, approved changes update the Living Brief, and a version snapshot plus a change-history timeline records how scope evolved (with JSON/PDF export).

## Project Structure

Static Frontend (works standalone on GitHub Pages):
- index.html — Application layout and views
- styles.css — Responsive SaaS UI and print-to-PDF stylesheet
- app.js — Quote verifier, rule-based analyser, checklist, brief & local storage

Node Server (enables persistent, cross-device client answer links):
- server.js — Dependency-free static server plus the `/api/briefready` endpoints (create-sheet, get-sheet, submit-answers, get-submissions)
- package.json — `npm start` runs the server on `0.0.0.0:$PORT`
- Dockerfile — Node 26 Alpine image, non-root user, port 3000
- scripts/api-check.js — Regression check for the answer-sheet round trip and static serving (`node scripts/api-check.js`)

Answer sheets are stored as JSON in `DATA_DIR` (default `./data`, git-ignored). Without the Node server the app still works as a static site: share links then carry their questions in the URL and answers stay in that browser only.

Optional Serverless AI Backend (for Vercel):
- api/analyse.js — Secure serverless AI extraction endpoint with rate limiting
- vercel.json — Vercel routing configuration
- .env.example — Environment variable template

## Deployment

### Option 1: Node Server (recommended — persistent client links)
1. Run `npm start` (or build the included Dockerfile) on any host that provides `PORT`.
2. Open the app, create a brief, generate the answer sheet, and click **Generate Shareable Link**.
3. The link now works from any browser or device: the client answers, and **Refresh Submissions** in the Client Answer Sheet tab pulls the answers in for owner review.

### Option 2: GitHub Pages (Static — 3 Files Only)
Works immediately using the built-in offline rule-based extractor and quote verifier.

1. Upload index.html, styles.css, and app.js to the root of your GitHub repository.
2. Go to Settings -> Pages.
3. Under Build and deployment, set Source to "Deploy from a branch" (main / /(root)).
4. Click Save. Your live site will be available at https://<your-username>.github.io/<repo-name>/.

### Option 3: Vercel (Static + Optional Serverless AI)
1. Import your GitHub repository in Vercel (https://vercel.com).
2. Use a lowercase Project Name (e.g., briefready-the-living-brief), keep Root Directory as ./, and Application Preset as Other.
3. (Optional for live AI extraction) Add api/analyse.js, package.json, and vercel.json to your repo, then add your key under Project Settings -> Environment Variables:
   - OPENAI_API_KEY = your API key
   - AI_MODEL = gpt-4o-mini (optional)
4. Click Deploy.

If /api/analyse is not configured or unavailable, BriefReady automatically falls back to its built-in rule-based analyser so every workflow continues to work offline.

## Privacy

- No account or login is required.
- Project data is stored in your browser's localStorage.
- Only the questions you deliberately share (Client Answer Sheet) leave the browser, and only when the Node server is running: the sheet and the client's submitted answers are stored in `data/sheets.json` on that server. Static-only deployments keep everything in the browser.
- Optional PII redaction masks email addresses and phone numbers before analysis.
