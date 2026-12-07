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

## Project Structure

Static Frontend (works standalone on GitHub Pages):
- index.html — Application layout and views
- styles.css — Responsive SaaS UI and print-to-PDF stylesheet
- app.js — Quote verifier, rule-based analyser, checklist, brief & local storage

Optional Serverless AI Backend (for Vercel):
- api/analyse.js — Secure serverless AI extraction endpoint with rate limiting
- package.json — Project metadata
- vercel.json — Vercel routing configuration
- .env.example — Environment variable template

## Deployment

### Option 1: GitHub Pages (Static — 3 Files Only)
Works immediately using the built-in offline rule-based extractor and quote verifier.

1. Upload index.html, styles.css, and app.js to the root of your GitHub repository.
2. Go to Settings -> Pages.
3. Under Build and deployment, set Source to "Deploy from a branch" (main / /(root)).
4. Click Save. Your live site will be available at https://<your-username>.github.io/<repo-name>/.

### Option 2: Vercel (Static + Optional Serverless AI)
1. Import your GitHub repository in Vercel (https://vercel.com).
2. Use a lowercase Project Name (e.g., briefready-the-living-brief), keep Root Directory as ./, and Application Preset as Other.
3. (Optional for live AI extraction) Add api/analyse.js, package.json, and vercel.json to your repo, then add your key under Project Settings -> Environment Variables:
   - OPENAI_API_KEY = your API key
   - AI_MODEL = gpt-4o-mini (optional)
4. Click Deploy.

If /api/analyse is not configured or unavailable, BriefReady automatically falls back to its built-in rule-based analyser so every workflow continues to work offline.

## Privacy

- No account or login is required.
- Project data is stored only in your browser's localStorage.
- Optional PII redaction masks email addresses and phone numbers before analysis.
