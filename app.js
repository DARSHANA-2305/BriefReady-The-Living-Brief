/* ==========================================================================
   BriefReady – The Living Brief (Round 2 Core Edition)
   Principle: AI proposes, code verifies.
   ========================================================================== */

(() => {
  "use strict";

  const STORAGE_KEYS = {
    PROJECTS: "briefready_projects_v2",
    SETTINGS: "briefready_settings_v2",
    INITIALIZED: "briefready_initialized_v2"
  };

  const DEFAULT_SETTINGS = {
    defaultRedactPii: false,
    offlineOnly: false,
    apiEndpoint: "/api/analyse",
    customVagueTerms: []
  };

  const BUILTIN_VAGUE_TERMS = [
    {
      word: "modern",
      why: "Subjective aesthetic label with no concrete visual references or design standard.",
      clarify: "Preferred colour palette, typography, layout references, or brand guidelines.",
      question: "Could you share two or three websites representing your preferred 'modern' design?"
    },
    {
      word: "simple",
      why: "Can mean minimal UI, fewer pages, or limited features—easily misunderstood.",
      clarify: "Exact number of pages, workflows, and features that can be excluded.",
      question: "When you say 'simple', which core features must be included and what can be left out?"
    },
    {
      word: "quickly",
      why: "Does not specify a calendar deadline, milestone schedule, or urgency constraint.",
      clarify: "Exact target launch date or hard business deadline.",
      question: "What is the exact project deadline or target launch date?"
    },
    {
      word: "ASAP",
      why: "Ambiguous urgency term that creates misaligned delivery expectations.",
      clarify: "Earliest realistic launch date and review turnaround expectations.",
      question: "What specific calendar date does 'ASAP' correspond to for launch?"
    },
    {
      word: "user-friendly",
      why: "Every client defines usability differently; lacks measurable criteria.",
      clarify: "Target audience, accessibility requirements, and key user journeys.",
      question: "Who is the primary audience, and are there specific usability or accessibility standards required?"
    },
    {
      word: "attractive",
      why: "Personal taste varies widely without visual benchmarks.",
      clarify: "Brand personality and reference examples.",
      question: "What visual style or reference sites best represent an 'attractive' result for your brand?"
    },
    {
      word: "professional",
      why: "Generic expectation that does not define tone, imagery, or polish level.",
      clarify: "Industry tone, copywriting quality, and visual assets available.",
      question: "What industry tone should the project reflect, and who will provide professional imagery and copy?"
    },
    {
      word: "fast",
      why: "Could refer to delivery timeline or technical page-load performance.",
      clarify: "Whether this refers to build schedule or performance targets (e.g., Core Web Vitals).",
      question: "By 'fast', do you mean a fast delivery timeline, fast page load performance, or both?"
    },
    {
      word: "secure",
      why: "Security scope ranges from basic HTTPS/auth to compliance audits (GDPR, PCI, SOC2).",
      clarify: "Required authentication methods, data handling rules, or compliance standards.",
      question: "Which specific security or compliance standards (such as HTTPS, 2FA, or GDPR) are required?"
    },
    {
      word: "easy to use",
      why: "Unmeasurable UX claim without defining admin or end-user workflows.",
      clarify: "Who will maintain the site/app and what level of CMS/admin control they need.",
      question: "Who will manage the system day-to-day, and what tasks need to be easiest for them?"
    }
  ];

  const FIXED_CHECKLIST_TEMPLATES = [
    { key: "pages", label: "Number of pages", categories: ["Deliverables", "Content requirements"] },
    { key: "features", label: "Required features", categories: ["Features"] },
    { key: "content_owner", label: "Content owner", categories: ["Content requirements", "Responsibilities"] },
    { key: "deadline", label: "Deadline", categories: ["Deadlines"] },
    { key: "deliverable_format", label: "Deliverable format", categories: ["Deliverables"] },
    { key: "acceptance", label: "Acceptance criteria", categories: ["Acceptance criteria"] },
    { key: "budget", label: "Budget", categories: ["Budget"] },
    { key: "revisions", label: "Revisions", categories: ["Revision requirements"] },
    { key: "hosting", label: "Hosting and domain", categories: ["Hosting and deployment requirements"] }
  ];

  const ALL_CATEGORIES = [
    "Project objectives",
    "Deliverables",
    "Features",
    "Constraints",
    "Deadlines",
    "Responsibilities",
    "Content requirements",
    "Budget",
    "Revision requirements",
    "Acceptance criteria",
    "Hosting and deployment requirements"
  ];

  const state = {
    projects: [],
    settings: { ...DEFAULT_SETTINGS },
    activeProjectId: null,
    activeView: "landing",
    activeWsTab: "highlights",
    reqFilter: "ALL",
    selectedReqId: null,
    unresolvedOnly: false
  };

  /* -------------------- Utilities -------------------- */

  function uid(prefix = "id") {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatDate(iso) {
    try {
      return new Date(iso).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric"
      });
    } catch {
      return "Unknown date";
    }
  }

  function showToast(message) {
    const container = document.getElementById("toast-container");
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3200);
  }

  function copyToClipboard(text, label = "Copied to clipboard") {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => showToast(label),
        () => fallbackCopy(text, label)
      );
    } else {
      fallbackCopy(text, label);
    }
  }

  function fallbackCopy(text, label) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      showToast(label);
    } catch {
      showToast("Unable to copy automatically. Please copy manually.");
    }
    ta.remove();
  }

  function redactPII(text) {
    let emails = 0;
    let phones = 0;
    let redacted = text.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, () => {
      emails += 1;
      return "[EMAIL_REDACTED]";
    });
    redacted = redacted.replace(/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?){2,4}\d{3,4}/g, (match) => {
      const digits = match.replace(/\D/g, "");
      if (digits.length >= 7 && digits.length <= 15) {
        phones += 1;
        return "[PHONE_REDACTED]";
      }
      return match;
    });
    return { text: redacted, emails, phones };
  }

  /* -------------------- Storage -------------------- */

  function loadStorage() {
    try {
      const rawSettings = localStorage.getItem(STORAGE_KEYS.SETTINGS);
      if (rawSettings) {
        state.settings = { ...DEFAULT_SETTINGS, ...JSON.parse(rawSettings) };
      }
    } catch {
      state.settings = { ...DEFAULT_SETTINGS };
    }

    try {
      const rawProjects = localStorage.getItem(STORAGE_KEYS.PROJECTS);
      if (rawProjects) {
        const parsed = JSON.parse(rawProjects);
        if (Array.isArray(parsed)) {
          state.projects = parsed;
        }
      }
    } catch {
      state.projects = [];
    }

    const initialized = localStorage.getItem(STORAGE_KEYS.INITIALIZED);
    if (!initialized) {
      if (state.projects.length === 0) {
        state.projects.unshift(createDemoProject());
        saveProjects();
      }
      localStorage.setItem(STORAGE_KEYS.INITIALIZED, "1");
    }
  }

  function saveProjects() {
    localStorage.setItem(STORAGE_KEYS.PROJECTS, JSON.stringify(state.projects));
  }

  function saveSettings() {
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(state.settings));
  }

  function getActiveProject() {
    return state.projects.find((p) => p.id === state.activeProjectId) || null;
  }

  /* -------------------- Vague-Term Detection (Rule-Based) -------------------- */

  function getAllVagueDictionary() {
    const custom = Array.isArray(state.settings.customVagueTerms) ? state.settings.customVagueTerms : [];
    return [...BUILTIN_VAGUE_TERMS, ...custom];
  }

  function splitIntoSentences(text) {
    return text
      .split(/(?<=[.!?])\s+|\n+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  function detectVagueTerms(text) {
    const dict = getAllVagueDictionary();
    const sentences = splitIntoSentences(text);
    const findings = [];
    const seenWords = new Set();

    dict.forEach((entry) => {
      const escaped = entry.word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const regex = new RegExp(`\\b${escaped}\\b`, "i");
      const match = text.match(regex);
      if (match && !seenWords.has(entry.word.toLowerCase())) {
        seenWords.add(entry.word.toLowerCase());
        const sentence = sentences.find((s) => regex.test(s)) || text.trim();
        findings.push({
          id: uid("vague"),
          word: match[0],
          canonical: entry.word,
          sentence,
          why: entry.why || "Term is subjective and lacks measurable acceptance criteria.",
          clarify: entry.clarify || "Concrete specifications, metrics, or examples.",
          question: entry.question || `Could you clarify what "${match[0]}" means in measurable terms for this project?`
        });
      }
    });

    return findings;
  }

  /* -------------------- Quote Verification Engine ("AI proposes, code verifies") -------------------- */

  function isPurelyVagueText(str) {
    const normalized = String(str || "").trim().toLowerCase();
    if (!normalized) return false;
    const dict = getAllVagueDictionary();
    return dict.some((d) => {
      const w = d.word.toLowerCase();
      return normalized === w || normalized.replace(/[.,!?;:"']/g, "") === w;
    });
  }

  function findExactMatch(originalText, quote) {
    if (!quote || typeof quote !== "string") return null;
    const trimmed = quote.trim();
    if (!trimmed) return null;

    let idx = originalText.indexOf(trimmed);
    if (idx !== -1) {
      return { start: idx, end: idx + trimmed.length, exact: originalText.slice(idx, idx + trimmed.length) };
    }

    idx = originalText.toLowerCase().indexOf(trimmed.toLowerCase());
    if (idx !== -1) {
      return { start: idx, end: idx + trimmed.length, exact: originalText.slice(idx, idx + trimmed.length) };
    }

    return null;
  }

  function findWeakKeywordFallback(originalText, candidateValue) {
    const words = String(candidateValue || "")
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length >= 4 && !["with", "from", "that", "this", "have", "will", "project", "client", "system"].includes(w));

    for (const w of words) {
      const regex = new RegExp(`\\b${w}\\b`, "i");
      const m = originalText.match(regex);
      if (m && typeof m.index === "number") {
        return { start: m.index, end: m.index + m[0].length, exact: m[0] };
      }
    }
    return null;
  }

  function verifyRequirements(originalText, rawList) {
    const report = {
      totalChecked: 0,
      verifiedQuotes: 0,
      downgradedClaims: 0,
      rejectedHallucinations: 0
    };

    const verified = [];

    (Array.isArray(rawList) ? rawList : []).forEach((item) => {
      if (!item || typeof item !== "object") return;
      report.totalChecked += 1;

      const status = ["CONFIRMED", "UNCLEAR", "MISSING"].includes(String(item.status).toUpperCase())
        ? String(item.status).toUpperCase()
        : "UNCLEAR";

      const category = ALL_CATEGORIES.includes(item.category) ? item.category : "Features";
      const name = String(item.name || "Requirement").trim();

      if (status === "MISSING") {
        verified.push({
          id: item.id || uid("req"),
          category,
          name,
          value: "Not stated",
          status: "MISSING",
          quote: "",
          matchStart: -1,
          matchEnd: -1,
          explanation: String(item.explanation || "Not provided in the client's original request.").trim(),
          verificationStatus: "verified_missing",
          verificationNote: "Verified absent from original text."
        });
        return;
      }

      const match = findExactMatch(originalText, item.quote);
      if (match) {
        if (status === "CONFIRMED" && (isPurelyVagueText(match.exact) || isPurelyVagueText(item.value))) {
          report.downgradedClaims += 1;
          verified.push({
            id: item.id || uid("req"),
            category,
            name,
            value: String(item.value || match.exact).trim(),
            status: "UNCLEAR",
            quote: match.exact,
            matchStart: match.start,
            matchEnd: match.end,
            explanation: `${String(item.explanation || "").trim()} Downgraded from Confirmed to Unclear because "${match.exact}" is subjective/vague.`.trim(),
            verificationStatus: "downgraded_vague",
            verificationNote: `Quote "${match.exact}" verified, but downgraded to Unclear because it is a vague term.`
          });
        } else {
          report.verifiedQuotes += 1;
          verified.push({
            id: item.id || uid("req"),
            category,
            name,
            value: String(item.value || match.exact).trim(),
            status,
            quote: match.exact,
            matchStart: match.start,
            matchEnd: match.end,
            explanation: String(item.explanation || `Explicitly supported by "${match.exact}".`).trim(),
            verificationStatus: "verified_quote",
            verificationNote: `Exact quote verified at characters ${match.start}–${match.end}.`
          });
        }
        return;
      }

      const weak = findWeakKeywordFallback(originalText, `${item.value || ""} ${name}`);
      if (weak) {
        report.downgradedClaims += 1;
        verified.push({
          id: item.id || uid("req"),
          category,
          name,
          value: String(item.value || weak.exact).trim(),
          status: "UNCLEAR",
          quote: weak.exact,
          matchStart: weak.start,
          matchEnd: weak.end,
          explanation: `Original claim lacked a verbatim quotation and was downgraded to Unclear using partial evidence "${weak.exact}".`,
          verificationStatus: "downgraded_unverified",
          verificationNote: "Proposed quote not found verbatim; downgraded to Unclear with keyword evidence."
        });
      } else {
        report.rejectedHallucinations += 1;
        verified.push({
          id: item.id || uid("req"),
          category,
          name,
          value: "Not stated",
          status: "MISSING",
          quote: "",
          matchStart: -1,
          matchEnd: -1,
          explanation: "Unsupported claim rejected by quote verifier (no matching text found in the original request).",
          verificationStatus: "rejected_hallucination",
          verificationNote: "Rejected unsupported claim: converted to Missing."
        });
      }
    });

    return { requirements: verified, verificationReport: report };
  }

  /* -------------------- Rule-Based Fallback / Local Extractor -------------------- */

  function extractByRules(originalText, categoryHint) {
    const reqs = [];
    const text = originalText;

    const addMatch = (pattern, category, name, status, valueFn, explanationFn) => {
      const m = text.match(pattern);
      if (m && typeof m.index === "number") {
        const quote = m[0];
        reqs.push({
          id: uid("req"),
          category,
          name,
          value: valueFn ? valueFn(quote) : quote,
          status,
          quote,
          explanation: explanationFn ? explanationFn(quote) : `Matched directly in request: "${quote}".`
        });
        return true;
      }
      return false;
    };

    const deliverableMatched = addMatch(
      /\b(e-?commerce\s+(?:website|store|site|platform)|web\s+app(?:lication)?|mobile\s+app(?:lication)?|landing\s+page|saas\s+platform|dashboard|website|web\s+site|portal|redesign)\b/i,
      "Deliverables",
      "Primary deliverable",
      "CONFIRMED",
      (q) => q.charAt(0).toUpperCase() + q.slice(1),
      (q) => `Explicitly requested deliverable: "${q}".`
    );

    const pagesMatched = addMatch(
      /\b(\d+\s+(?:pages?|screens?|views?))\b/i,
      "Deliverables",
      "Number of pages",
      "CONFIRMED",
      (q) => q,
      (q) => `Explicit page/screen count stated: "${q}".`
    );

    const featurePatterns = [
      { re: /\b(login\s+system|user\s+login|authentication|sign\s+up|sso|o-?auth)\b/i, name: "Authentication / Login" },
      { re: /\b(payment\s+integration|stripe|paypal|checkout|payment\s+gateway|billing|subscriptions?)\b/i, name: "Payment integration" },
      { re: /\b(shopping\s+cart|cart\s+system|product\s+catalog(?:ue)?)\b/i, name: "Shopping cart / Catalog" },
      { re: /\b(admin\s+(?:panel|dashboard)|cms|content\s+management)\b/i, name: "Admin / CMS" },
      { re: /\b(contact\s+form|lead\s+form|booking\s+system|appointments?|calendar)\b/i, name: "Forms / Booking" },
      { re: /\b(search\s+(?:bar|feature|function)|filtering|analytics|reporting|blog|notifications?|chat)\b/i, name: "Additional functional feature" }
    ];

    let anyFeature = false;
    featurePatterns.forEach((fp) => {
      const m = text.match(fp.re);
      if (m) {
        anyFeature = true;
        reqs.push({
          id: uid("req"),
          category: "Features",
          name: fp.name,
          value: m[0].charAt(0).toUpperCase() + m[0].slice(1),
          status: "CONFIRMED",
          quote: m[0],
          explanation: `Explicitly requested feature: "${m[0]}".`
        });
      }
    });

    addMatch(
      /\b(modern|minimalist?|clean|sleek|attractive|professional|simple)\b/i,
      "Project objectives",
      "Visual style",
      "UNCLEAR",
      (q) => q.charAt(0).toUpperCase() + q.slice(1),
      (q) => `Client mentioned "${q}", which is subjective and needs visual references.`
    );

    addMatch(
      /\b(to\s+(?:increase\s+sales|generate\s+leads|sell\s+products|automate\s+[\w\s]{2,25}|launch\s+an?\s+mvp))\b/i,
      "Project objectives",
      "Business objective",
      "CONFIRMED",
      (q) => q,
      (q) => `Client stated business goal: "${q}".`
    );

    const explicitDeadline = addMatch(
      /\b((?:by|before|until)\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:,?\s+\d{4})?|\d{4}-\d{2}-\d{2}|within\s+\d+\s+(?:days?|weeks?|months?))\b/i,
      "Deadlines",
      "Project deadline",
      "CONFIRMED",
      (q) => q,
      (q) => `Specific timeline stated: "${q}".`
    );
    if (!explicitDeadline) {
      addMatch(
        /\b(quickly|asap|urgent(?:ly)?|soon|right\s+away|fast)\b/i,
        "Deadlines",
        "Deadline",
        "UNCLEAR",
        (q) => q.charAt(0).toUpperCase() + q.slice(1),
        (q) => `"${q}" indicates urgency without a concrete calendar date.`
      );
    }

    const explicitBudget = addMatch(
      /([$£€]\s?\d[\d,]*(?:\.\d{2})?(?:k)?|\b\d[\d,]*\s?(?:usd|eur|gbp|dollars|euros|pounds)\b)/i,
      "Budget",
      "Budget",
      "CONFIRMED",
      (q) => q,
      (q) => `Explicit budget range/amount provided: "${q}".`
    );
    if (!explicitBudget) {
      addMatch(
        /\b(affordable|cheap|low\s+cost|tight\s+budget|reasonable\s+budget)\b/i,
        "Budget",
        "Budget",
        "UNCLEAR",
        (q) => q,
        (q) => `"${q}" mentions cost sensitivity without a numeric budget.`
      );
    }

    addMatch(
      /\b(\d+\s+(?:rounds?\s+of\s+)?revisions?|unlimited\s+revisions?)\b/i,
      "Revision requirements",
      "Revision allowance",
      "CONFIRMED",
      (q) => q,
      (q) => `Revision terms stated: "${q}".`
    );

    const contentMatched = addMatch(
      /\b((?:we|i|client)\s+will\s+provide\s+[\w\s,]{3,40}|need\s+copywriting|provide\s+(?:text|images|photos|logo|content))\b/i,
      "Content requirements",
      "Content provider",
      "CONFIRMED",
      (q) => q,
      (q) => `Content responsibility mentioned: "${q}".`
    );

    const hostingMatched = addMatch(
      /\b(vercel|netlify|aws|shopify|wordpress|webflow|heroku|digitalocean|cpanel|custom\s+domain)\b/i,
      "Hosting and deployment requirements",
      "Hosting and domain",
      "CONFIRMED",
      (q) => q,
      (q) => `Hosting/platform preference stated: "${q}".`
    );

    const constraintsMatched = addMatch(
      /\b(gdpr|hipaa|pci|wcag|mobile-?first|responsive|react|next\.?js|no\s+wordpress)\b/i,
      "Constraints",
      "Technical / compliance constraint",
      "CONFIRMED",
      (q) => q,
      (q) => `Explicit constraint noted: "${q}".`
    );

    const acceptanceMatched = addMatch(
      /\b(99\.\d+%\s+uptime|lighthouse\s+score|uat\s+sign-?off|cross-?browser)\b/i,
      "Acceptance criteria",
      "Acceptance criteria",
      "CONFIRMED",
      (q) => q,
      (q) => `Acceptance requirement stated: "${q}".`
    );

    const hasCategory = (cat) => reqs.some((r) => r.category === cat);

    if (!deliverableMatched) {
      reqs.push({
        id: uid("req"),
        category: "Deliverables",
        name: "Deliverable format",
        value: "Not stated",
        status: "MISSING",
        quote: "",
        explanation: `No explicit deliverable format found (category selected: ${categoryHint}).`
      });
    }
    if (!pagesMatched) {
      reqs.push({
        id: uid("req"),
        category: "Deliverables",
        name: "Number of pages",
        value: "Not stated",
        status: "MISSING",
        quote: "",
        explanation: "The client did not specify the number of pages or screens."
      });
    }
    if (!anyFeature) {
      reqs.push({
        id: uid("req"),
        category: "Features",
        name: "Required features",
        value: "Not stated",
        status: "MISSING",
        quote: "",
        explanation: "No specific functional features were listed in the request."
      });
    }
    if (!contentMatched) {
      reqs.push({
        id: uid("req"),
        category: "Content requirements",
        name: "Content provider",
        value: "Not stated",
        status: "MISSING",
        quote: "",
        explanation: "It is not stated who will provide copy, images, and branding assets."
      });
    }
    if (!hasCategory("Deadlines")) {
      reqs.push({
        id: uid("req"),
        category: "Deadlines",
        name: "Deadline",
        value: "Not stated",
        status: "MISSING",
        quote: "",
        explanation: "No deadline or target launch date was mentioned."
      });
    }
    if (!hasCategory("Budget")) {
      reqs.push({
        id: uid("req"),
        category: "Budget",
        name: "Budget",
        value: "Not stated",
        status: "MISSING",
        quote: "",
        explanation: "No budget or spending range was provided."
      });
    }
    if (!hasCategory("Revision requirements")) {
      reqs.push({
        id: uid("req"),
        category: "Revision requirements",
        name: "Revisions",
        value: "Not stated",
        status: "MISSING",
        quote: "",
        explanation: "Number of included revision rounds is not stated."
      });
    }
    if (!hostingMatched) {
      reqs.push({
        id: uid("req"),
        category: "Hosting and deployment requirements",
        name: "Hosting and domain",
        value: "Not stated",
        status: "MISSING",
        quote: "",
        explanation: "Hosting environment and domain ownership were not specified."
      });
    }
    if (!acceptanceMatched) {
      reqs.push({
        id: uid("req"),
        category: "Acceptance criteria",
        name: "Acceptance criteria",
        value: "Not stated",
        status: "MISSING",
        quote: "",
        explanation: "No criteria for sign-off or completion were provided."
      });
    }
    if (!constraintsMatched) {
      reqs.push({
        id: uid("req"),
        category: "Constraints",
        name: "Technical or regulatory constraints",
        value: "Not stated",
        status: "MISSING",
        quote: "",
        explanation: "No technical, browser, or compliance constraints were mentioned."
      });
    }
    if (!hasCategory("Responsibilities")) {
      reqs.push({
        id: uid("req"),
        category: "Responsibilities",
        name: "Client vs. delivery responsibilities",
        value: "Not stated",
        status: "MISSING",
        quote: "",
        explanation: "Responsibilities for approvals, testing, and asset delivery are not stated."
      });
    }

    return reqs;
  }

  /* -------------------- Decision Checklist Generator -------------------- */

  function buildDecisionChecklist(requirements) {
    return FIXED_CHECKLIST_TEMPLATES.map((tpl) => {
      const matching = requirements.filter((r) => {
        const lowerName = r.name.toLowerCase();
        if (tpl.key === "pages") return lowerName.includes("page") || lowerName.includes("screen");
        if (tpl.key === "content_owner") return r.category === "Content requirements" || r.category === "Responsibilities";
        if (tpl.key === "deliverable_format") return r.category === "Deliverables" && !lowerName.includes("page");
        return tpl.categories.includes(r.category);
      });

      let status = "MISSING";
      let value = "Not stated";

      const confirmed = matching.filter((m) => m.status === "CONFIRMED");
      const unclear = matching.filter((m) => m.status === "UNCLEAR");

      if (confirmed.length > 0 && unclear.length === 0) {
        status = "CONFIRMED";
        value = confirmed.map((c) => c.value).join("; ");
      } else if (unclear.length > 0 || confirmed.length > 0) {
        status = "UNCLEAR";
        value = [...confirmed, ...unclear].map((c) => `${c.value} (${c.status.toLowerCase()})`).join("; ");
      }

      return {
        id: uid("chk"),
        key: tpl.key,
        label: tpl.label,
        clientStatus: status,
        value,
        notes: "",
        flaggedForReview: status !== "CONFIRMED",
        internalReviewDone: false,
        isCustom: false
      };
    });
  }

  /* -------------------- Editable Brief Generator -------------------- */

  function generateBriefFromAnalysis(projectName, category, originalText, requirements) {
    const confirmed = requirements.filter((r) => r.status === "CONFIRMED");
    const unclear = requirements.filter((r) => r.status === "UNCLEAR");
    const missing = requirements.filter((r) => r.status === "MISSING");

    const summarizeCat = (cats, fallback = "To be confirmed") => {
      const matches = requirements.filter((r) => cats.includes(r.category) && r.status !== "MISSING");
      if (matches.length === 0) return fallback;
      return matches
        .map((m) => (m.status === "CONFIRMED" ? m.value : `${m.value} (To be confirmed)`))
        .join("; ");
    };

    const confirmedDeliverables = confirmed.filter((r) => r.category === "Deliverables").map((r) => r.value);
    const confirmedFeatures = confirmed.filter((r) => r.category === "Features").map((r) => r.value);

    return {
      title: projectName,
      overview: `Structured living brief for "${projectName}" (${category}). Based strictly on client request (${confirmed.length} confirmed, ${unclear.length} unclear, ${missing.length} missing).`,
      objectives: summarizeCat(["Project objectives"]),
      confirmedItems: confirmed.map((r) => `${r.name}: ${r.value} (Quote: "${r.quote}")`),
      unclearItems: unclear.map((r) => `${r.name}: "${r.value}" — To be confirmed`),
      missingItems: missing.map((r) => `${r.name}: To be confirmed`),
      deliverables: confirmedDeliverables.length ? confirmedDeliverables.join(", ") : summarizeCat(["Deliverables"]),
      features: confirmedFeatures.length ? confirmedFeatures.join(", ") : summarizeCat(["Features"]),
      constraints: summarizeCat(["Constraints"]),
      deadline: summarizeCat(["Deadlines"]),
      responsibilities: summarizeCat(["Content requirements", "Responsibilities"]),
      budget: summarizeCat(["Budget"]),
      revisions: summarizeCat(["Revision requirements"]),
      acceptance: summarizeCat(["Acceptance criteria"]),
      hosting: summarizeCat(["Hosting and deployment requirements"])
    };
  }

  /* -------------------- Prioritised Client Questions Generator -------------------- */

  function generateClientQuestions(requirements, vagueTerms) {
    const questions = [];
    const seen = new Set();

    const pushQ = (priority, text, source) => {
      const clean = String(text || "").trim();
      if (!clean || seen.has(clean.toLowerCase())) return;
      seen.add(clean.toLowerCase());
      questions.push({ id: uid("q"), priority, text: clean, source });
    };

    const hasMissingOrUnclear = (cat, nameSub = "") =>
      requirements.some(
        (r) =>
          r.status !== "CONFIRMED" &&
          (r.category === cat || (nameSub && r.name.toLowerCase().includes(nameSub)))
      );

    if (hasMissingOrUnclear("Deliverables", "page")) {
      pushQ("High", "What should the project accomplish, and approximately how many pages or screens are required?", "Scope & Pages");
    }
    if (hasMissingOrUnclear("Features")) {
      pushQ("High", "Which specific features and integrations are required for the initial launch?", "Features");
    }
    if (hasMissingOrUnclear("Deadlines")) {
      pushQ("High", "What is the exact target launch date or hard project deadline?", "Deadline");
    }
    if (hasMissingOrUnclear("Budget")) {
      pushQ("High", "What is your allocated budget range for this project?", "Budget");
    }

    if (hasMissingOrUnclear("Content requirements") || hasMissingOrUnclear("Responsibilities")) {
      pushQ("Medium", "Who will provide the text copy, images, branding, and logo?", "Content Owner");
    }

    vagueTerms.forEach((vt) => {
      const prio = ["quickly", "asap", "fast"].includes(vt.canonical.toLowerCase()) ? "High" : "Medium";
      pushQ(prio, vt.question, `Vague term: "${vt.word}"`);
    });

    if (hasMissingOrUnclear("Acceptance criteria")) {
      pushQ("Medium", "What acceptance criteria or milestones will determine project completion and sign-off?", "Acceptance Criteria");
    }
    if (hasMissingOrUnclear("Hosting and deployment requirements")) {
      pushQ("Low", "Do you already have a domain name and hosting provider, or should we recommend and set them up?", "Hosting & Domain");
    }
    if (hasMissingOrUnclear("Revision requirements")) {
      pushQ("Low", "How many rounds of design and content revisions would you like included?", "Revisions");
    }
    if (hasMissingOrUnclear("Constraints")) {
      pushQ("Low", "Are there any technical, browser, accessibility, or compliance constraints (e.g., GDPR, WCAG) we must follow?", "Constraints");
    }

    return questions;
  }

  /* -------------------- Demo Project -------------------- */

  function createDemoProject() {
    const originalRequest = "Build a modern website quickly.";
    const rawReqs = [
      {
        id: "demo_req_1",
        category: "Deliverables",
        name: "Deliverable",
        value: "Website",
        status: "CONFIRMED",
        quote: "website",
        explanation: 'Explicitly requested deliverable supported verbatim by "website".'
      },
      {
        id: "demo_req_2",
        category: "Project objectives",
        name: "Visual style",
        value: "Modern",
        status: "UNCLEAR",
        quote: "modern",
        explanation: '"modern" is subjective and requires visual reference examples.'
      },
      {
        id: "demo_req_3",
        category: "Deadlines",
        name: "Deadline",
        value: "Quickly",
        status: "UNCLEAR",
        quote: "quickly",
        explanation: '"quickly" expresses urgency without a specific launch date.'
      },
      {
        id: "demo_req_4",
        category: "Deliverables",
        name: "Number of pages",
        value: "Not stated",
        status: "MISSING",
        quote: "",
        explanation: "The client did not mention how many pages are required."
      },
      {
        id: "demo_req_5",
        category: "Features",
        name: "Required features",
        value: "Not stated",
        status: "MISSING",
        quote: "",
        explanation: "No specific website features or integrations were provided."
      },
      {
        id: "demo_req_6",
        category: "Content requirements",
        name: "Content provider",
        value: "Not stated",
        status: "MISSING",
        quote: "",
        explanation: "No mention of who will supply copy, images, or logo."
      },
      {
        id: "demo_req_7",
        category: "Budget",
        name: "Budget",
        value: "Not stated",
        status: "MISSING",
        quote: "",
        explanation: "No project budget or range was stated."
      },
      {
        id: "demo_req_8",
        category: "Hosting and deployment requirements",
        name: "Hosting and domain",
        value: "Not stated",
        status: "MISSING",
        quote: "",
        explanation: "Hosting platform and domain availability are missing."
      },
      {
        id: "demo_req_9",
        category: "Acceptance criteria",
        name: "Acceptance criteria",
        value: "Not stated",
        status: "MISSING",
        quote: "",
        explanation: "Criteria for final approval were not specified."
      }
    ];

    const { requirements, verificationReport } = verifyRequirements(originalRequest, rawReqs);
    const vagueTerms = detectVagueTerms(originalRequest);
    const checklist = buildDecisionChecklist(requirements);
    const brief = generateBriefFromAnalysis("Demo: Modern Website Request", "Website", originalRequest, requirements);
    const questions = generateClientQuestions(requirements, vagueTerms);

    return {
      id: "demo_modern_website",
      name: "Demo: Modern Website Request",
      category: "Website",
      originalRequest,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      isDemo: true,
      engineUsed: "Demonstration Data (Code Verified)",
      requirements,
      verificationReport,
      vagueTerms,
      checklist,
      brief,
      questions
    };
  }

  /* -------------------- AI + Rule-Based Analysis Pipeline -------------------- */

  async function runAnalysisPipeline({ name, category, rawRequest, redactPii, localOnly }) {
    let textToStore = rawRequest.trim();
    let redactedInfo = { emails: 0, phones: 0 };

    if (redactPii) {
      const res = redactPII(textToStore);
      textToStore = res.text;
      redactedInfo = { emails: res.emails, phones: res.phones };
    }

    let rawCandidateReqs = null;
    let engineUsed = "Local Rules + Code Verified";

    if (!localOnly) {
      const endpoint = (state.settings.apiEndpoint || "/api/analyse").trim();
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            projectName: name,
            category,
            requestText: textToStore
          })
        });

        if (response.ok) {
          const data = await response.json();
          if (data && Array.isArray(data.requirements) && data.requirements.length > 0) {
            rawCandidateReqs = data.requirements;
            engineUsed = data.model ? `AI (${data.model}) + Code Verified` : "AI Server + Code Verified";
          }
        }
      } catch {
        // Automatic fallback to local rule-based extraction on static hosts (e.g., GitHub Pages)
      }
    }

    if (!rawCandidateReqs) {
      rawCandidateReqs = extractByRules(textToStore, category);
    }

    const { requirements, verificationReport } = verifyRequirements(textToStore, rawCandidateReqs);
    const vagueTerms = detectVagueTerms(textToStore);
    const checklist = buildDecisionChecklist(requirements);
    const brief = generateBriefFromAnalysis(name, category, textToStore, requirements);
    const questions = generateClientQuestions(requirements, vagueTerms);

    const project = {
      id: uid("proj"),
      name,
      category,
      originalRequest: textToStore,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      isDemo: false,
      engineUsed,
      redactedInfo,
      requirements,
      verificationReport,
      vagueTerms,
      checklist,
      brief,
      questions
    };

    state.projects.unshift(project);
    saveProjects();
    return project;
  }

  /* -------------------- Navigation & Rendering -------------------- */

  function navigateTo(viewName) {
    if (state.activeView === "workspace" && state.activeWsTab === "brief") {
      const active = getActiveProject();
      if (active) syncBriefFromDom(active);
    }

    state.activeView = viewName;
    document.querySelectorAll(".view").forEach((el) => el.classList.remove("active"));
    const target = document.getElementById(`view-${viewName}`);
    if (target) target.classList.add("active");

    document.querySelectorAll(".nav-link").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.nav === viewName);
      if (btn.dataset.nav === viewName) {
        btn.setAttribute("aria-current", "page");
      } else {
        btn.removeAttribute("aria-current");
      }
    });

    const mainNav = document.getElementById("main-nav");
    const menuBtn = document.getElementById("mobile-menu-toggle");
    mainNav.classList.remove("open");
    menuBtn.setAttribute("aria-expanded", "false");

    if (viewName === "dashboard") renderDashboard();
    if (viewName === "saved") renderSavedProjects();
    if (viewName === "settings") renderSettings();
    if (viewName === "create") syncCreateDefaults();
    if (viewName === "workspace") renderWorkspace();

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function switchWorkspaceTab(tabName) {
    if (state.activeWsTab === "brief" && tabName !== "brief") {
      const active = getActiveProject();
      if (active) syncBriefFromDom(active);
    }

    state.activeWsTab = tabName;
    document.querySelectorAll(".ws-tab").forEach((btn) => {
      const active = btn.dataset.wsTab === tabName;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    document.querySelectorAll(".ws-panel").forEach((panel) => {
      panel.classList.toggle("active", panel.id === `ws-panel-${tabName}`);
    });
  }

  function countStatuses(project) {
    let confirmed = 0;
    let unclear = 0;
    let missing = 0;
    (project.requirements || []).forEach((r) => {
      if (r.status === "CONFIRMED") confirmed += 1;
      else if (r.status === "UNCLEAR") unclear += 1;
      else missing += 1;
    });
    return { confirmed, unclear, missing, total: (project.requirements || []).length };
  }

  function renderProjectCards(container, projects) {
    if (!projects.length) {
      container.innerHTML = `
        <div class="card empty-state">
          <h3>No projects found</h3>
          <p class="muted-text">Create your first brief or load the demonstration project to explore BriefReady.</p>
          <button type="button" class="btn btn-primary" data-nav="create">Create New Brief</button>
        </div>
      `;
      return;
    }

    container.innerHTML = projects
      .map((p) => {
        const c = countStatuses(p);
        return `
          <article class="card project-card">
            <div>
              <div class="project-card-top">
                <div>
                  <h3>${escapeHtml(p.name)}</h3>
                  <div class="project-meta">${escapeHtml(p.category)} • ${formatDate(p.createdAt)} • ${c.total} requirements</div>
                </div>
                ${p.isDemo ? '<span class="demo-tag">Demonstration Data</span>' : ""}
              </div>
            </div>
            <div class="project-counts">
              <span class="status-pill status-confirmed">✓ ${c.confirmed} Confirmed</span>
              <span class="status-pill status-unclear">⚠ ${c.unclear} Unclear</span>
              <span class="status-pill status-missing">○ ${c.missing} Missing</span>
            </div>
            <div class="project-card-actions">
              <button type="button" class="btn btn-primary btn-sm" data-open-project="${escapeHtml(p.id)}">Open Project</button>
              <button type="button" class="btn btn-danger btn-sm" data-delete-project="${escapeHtml(p.id)}">Delete</button>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderDashboard() {
    let totalConfirmed = 0;
    let totalUnclear = 0;
    let totalMissing = 0;

    state.projects.forEach((p) => {
      const c = countStatuses(p);
      totalConfirmed += c.confirmed;
      totalUnclear += c.unclear;
      totalMissing += c.missing;
    });

    document.getElementById("stat-total-projects").textContent = String(state.projects.length);
    document.getElementById("stat-confirmed").textContent = String(totalConfirmed);
    document.getElementById("stat-unclear").textContent = String(totalUnclear);
    document.getElementById("stat-missing").textContent = String(totalMissing);

    const recent = [...state.projects]
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 6);

    renderProjectCards(document.getElementById("dashboard-projects-list"), recent);
  }

  function renderSavedProjects() {
    const query = (document.getElementById("saved-search-input").value || "").trim().toLowerCase();
    const filtered = state.projects.filter((p) => {
      if (!query) return true;
      return (
        p.name.toLowerCase().includes(query) ||
        p.category.toLowerCase().includes(query) ||
        p.originalRequest.toLowerCase().includes(query)
      );
    });
    renderProjectCards(document.getElementById("saved-projects-list"), filtered);
  }

  /* -------------------- Workspace Rendering -------------------- */

  function renderWorkspace() {
    const project = getActiveProject();
    if (!project) {
      navigateTo("dashboard");
      return;
    }

    document.getElementById("workspace-project-title").textContent = project.name;
    document.getElementById("workspace-project-meta").textContent =
      `${project.category} • Created ${formatDate(project.createdAt)} • Updated ${formatDate(project.updatedAt)}`;
    document.getElementById("ws-demo-badge").classList.toggle("hidden", !project.isDemo);
    document.getElementById("ws-engine-badge").textContent = project.engineUsed || "Code Verified";

    const vr = project.verificationReport || { verifiedQuotes: 0, downgradedClaims: 0, rejectedHallucinations: 0 };
    document.getElementById("ws-verification-banner").innerHTML = `
      <div>
        <strong>Quote Verification ("AI proposes, code verifies"):</strong>
        <span>${vr.verifiedQuotes} verified quote(s)</span> •
        <span>${vr.downgradedClaims} downgraded claim(s)</span> •
        <span>${vr.rejectedHallucinations} unsupported claim(s) rejected</span>
      </div>
      <span class="muted-text">Exact original text preserved</span>
    `;

    document.getElementById("count-vague-tab").textContent = String((project.vagueTerms || []).length);
    const unresolvedCount = (project.checklist || []).filter((c) => c.clientStatus !== "CONFIRMED").length;
    document.getElementById("count-checklist-tab").textContent = String(unresolvedCount);
    document.getElementById("count-questions-tab").textContent = String((project.questions || []).length);

    renderHighlightsPanel(project);
    renderRequirementsPanel(project);
    renderVagueTermsPanel(project);
    renderChecklistPanel(project);
    renderBriefPanel(project);
    renderQuestionsPanel(project);
  }

  function renderHighlightsPanel(project) {
    const text = project.originalRequest;
    const reqs = project.requirements || [];

    const candidates = reqs
      .filter((r) => r.status !== "MISSING" && typeof r.matchStart === "number" && r.matchStart >= 0 && r.matchEnd > r.matchStart && r.matchEnd <= text.length)
      .sort((a, b) => a.matchStart - b.matchStart || (a.status === "CONFIRMED" ? -1 : 1));

    const spans = [];
    candidates.forEach((r) => {
      const existing = spans.find((s) => s.start === r.matchStart && s.end === r.matchEnd);
      if (existing) {
        existing.reqIds.push(r.id);
        return;
      }
      const last = spans[spans.length - 1];
      if (!last || r.matchStart >= last.end) {
        spans.push({
          start: r.matchStart,
          end: r.matchEnd,
          status: r.status,
          reqIds: [r.id]
        });
      }
    });

    let html = "";
    let cursor = 0;
    spans.forEach((sp) => {
      if (sp.start > cursor) {
        html += escapeHtml(text.slice(cursor, sp.start));
      }
      const cls = sp.status === "CONFIRMED" ? "hl-confirmed" : "hl-unclear";
      const activeCls = sp.reqIds.includes(state.selectedReqId) ? "hl-active" : "";
      const slice = escapeHtml(text.slice(sp.start, sp.end));
      html += `<button type="button" class="hl-span ${cls} ${activeCls}" data-hl-reqs="${escapeHtml(sp.reqIds.join(","))}" title="Click to inspect linked requirement">${slice}</button>`;
      cursor = sp.end;
    });
    if (cursor < text.length) {
      html += escapeHtml(text.slice(cursor));
    }

    document.getElementById("original-request-highlighted").innerHTML = html || escapeHtml(text);

    const missingReqs = reqs.filter((r) => r.status === "MISSING");
    const gapsContainer = document.getElementById("missing-gaps-chips");
    if (!missingReqs.length) {
      gapsContainer.innerHTML = `<span class="muted-text">No missing gaps detected.</span>`;
    } else {
      gapsContainer.innerHTML = missingReqs
        .map(
          (r) =>
            `<button type="button" class="gap-chip" data-jump-req="${escapeHtml(r.id)}">○ ${escapeHtml(r.name)}</button>`
        )
        .join("");
    }
  }

  function renderRequirementsPanel(project) {
    const reqs = project.requirements || [];
    const counts = countStatuses(project);
    document.getElementById("rf-all").textContent = String(counts.total);
    document.getElementById("rf-confirmed").textContent = String(counts.confirmed);
    document.getElementById("rf-unclear").textContent = String(counts.unclear);
    document.getElementById("rf-missing").textContent = String(counts.missing);

    document.querySelectorAll("[data-req-filter]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.reqFilter === state.reqFilter);
    });

    const filtered = reqs.filter((r) => state.reqFilter === "ALL" || r.status === state.reqFilter);
    const listEl = document.getElementById("requirements-cards-list");

    if (!filtered.length) {
      listEl.innerHTML = `<div class="muted-text">No requirements match the selected filter.</div>`;
      return;
    }

    listEl.innerHTML = filtered
      .map((r) => {
        const badgeClass =
          r.status === "CONFIRMED"
            ? "status-confirmed"
            : r.status === "UNCLEAR"
              ? "status-unclear"
              : "status-missing";
        const badgeText =
          r.status === "CONFIRMED"
            ? "✓ Confirmed"
            : r.status === "UNCLEAR"
              ? "⚠ Unclear"
              : "○ Missing";
        const selectedCls = state.selectedReqId === r.id ? "req-selected" : "";

        return `
          <article class="req-card ${selectedCls}" id="req-card-${escapeHtml(r.id)}" data-req-card="${escapeHtml(r.id)}">
            <div class="req-card-head">
              <div>
                <div class="req-cat">${escapeHtml(r.category)}</div>
                <h3 class="req-title">${escapeHtml(r.name)}</h3>
              </div>
              <span class="status-pill ${badgeClass}">${badgeText}</span>
            </div>
            <p class="req-value">${escapeHtml(r.value)}</p>
            ${
              r.quote
                ? `<div class="req-quote"><strong>Original quote:</strong> “${escapeHtml(r.quote)}”</div>`
                : `<div class="req-quote"><strong>Original quote:</strong> <span class="muted-text">None (not stated)</span></div>`
            }
            <p class="req-explanation">${escapeHtml(r.explanation)}</p>
            <div class="verify-badge">🛡 ${escapeHtml(r.verificationNote || "Code verified")}</div>
          </article>
        `;
      })
      .join("");
  }

  function renderVagueTermsPanel(project) {
    const terms = project.vagueTerms || [];
    const listEl = document.getElementById("vague-terms-list");
    if (!terms.length) {
      listEl.innerHTML = `<p class="muted-text">No vague terms detected in the original request.</p>`;
      return;
    }

    listEl.innerHTML = terms
      .map(
        (t) => `
        <article class="vague-card">
          <div class="vague-card-head">
            <span class="vague-word">⚠ “${escapeHtml(t.word)}”</span>
            <button type="button" class="btn btn-secondary btn-xs" data-copy-text="${escapeHtml(t.question)}">Copy Question</button>
          </div>
          <div class="vague-grid">
            <div>
              <p><strong>Original sentence:</strong> “${escapeHtml(t.sentence)}”</p>
              <p><strong>Why it is unclear:</strong> ${escapeHtml(t.why)}</p>
            </div>
            <div>
              <p><strong>What needs clarification:</strong> ${escapeHtml(t.clarify)}</p>
              <p><strong>Suggested client question:</strong> ${escapeHtml(t.question)}</p>
            </div>
          </div>
        </article>
      `
      )
      .join("");
  }

  function renderChecklistPanel(project) {
    const items = project.checklist || [];
    const visible = state.unresolvedOnly ? items.filter((i) => i.clientStatus !== "CONFIRMED") : items;
    const container = document.getElementById("decision-checklist-container");

    if (!visible.length) {
      container.innerHTML = `<p class="muted-text">All checklist decisions are currently confirmed by client request.</p>`;
      return;
    }

    container.innerHTML = visible
      .map((item) => {
        const cls =
          item.clientStatus === "CONFIRMED"
            ? "status-confirmed"
            : item.clientStatus === "UNCLEAR"
              ? "status-unclear"
              : "status-missing";
        const label =
          item.clientStatus === "CONFIRMED"
            ? "✓ Confirmed"
            : item.clientStatus === "UNCLEAR"
              ? "⚠ Unclear"
              : "○ Missing";

        return `
          <div class="checklist-item" data-chk-id="${escapeHtml(item.id)}">
            <div>
              <div class="checklist-item-title">${escapeHtml(item.label)}</div>
              <span class="status-pill ${cls}">${label}</span>
              <div class="checklist-review-note">
                ${item.internalReviewDone ? "Internal review completed (does not replace client confirmation)" : "Awaiting internal/client confirmation"}
              </div>
            </div>
            <div>
              <input type="text" class="brief-input chk-value-input" data-chk-field="value" value="${escapeHtml(item.value)}" placeholder="Extracted value or notes">
            </div>
            <div class="checklist-controls">
              <label class="checkbox-label">
                <input type="checkbox" class="chk-flag-input" ${item.flaggedForReview ? "checked" : ""}>
                <span>Flag for review</span>
              </label>
              <label class="checkbox-label">
                <input type="checkbox" class="chk-review-input" ${item.internalReviewDone ? "checked" : ""}>
                <span>Internal review done</span>
              </label>
              ${
                item.isCustom
                  ? `<button type="button" class="btn btn-danger btn-xs" data-del-chk="${escapeHtml(item.id)}">Remove</button>`
                  : ""
              }
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderBriefList(ulId, items, listKey) {
    const ul = document.getElementById(ulId);
    if (!items.length) {
      ul.innerHTML = `<li class="muted-text">None listed</li>`;
      return;
    }
    ul.innerHTML = items
      .map(
        (val, idx) => `
        <li>
          <input type="text" value="${escapeHtml(val)}" data-brief-list="${listKey}" data-brief-idx="${idx}">
          <button type="button" class="btn btn-danger btn-xs" data-del-brief-item="${listKey}" data-brief-idx="${idx}" aria-label="Delete item">✕</button>
        </li>
      `
      )
      .join("");
  }

  function renderBriefPanel(project) {
    const b = project.brief;
    document.getElementById("brief-title").value = b.title || "";
    document.getElementById("brief-overview").value = b.overview || "";
    document.getElementById("brief-objectives").value = b.objectives || "To be confirmed";
    document.getElementById("brief-constraints").value = b.constraints || "To be confirmed";
    document.getElementById("brief-deliverables").value = b.deliverables || "To be confirmed";
    document.getElementById("brief-features").value = b.features || "To be confirmed";
    document.getElementById("brief-deadline").value = b.deadline || "To be confirmed";
    document.getElementById("brief-budget").value = b.budget || "To be confirmed";
    document.getElementById("brief-revisions").value = b.revisions || "To be confirmed";
    document.getElementById("brief-responsibilities").value = b.responsibilities || "To be confirmed";
    document.getElementById("brief-acceptance").value = b.acceptance || "To be confirmed";
    document.getElementById("brief-hosting").value = b.hosting || "To be confirmed";

    renderBriefList("brief-list-confirmed", b.confirmedItems || [], "confirmedItems");
    renderBriefList("brief-list-unclear", b.unclearItems || [], "unclearItems");
    renderBriefList("brief-list-missing", b.missingItems || [], "missingItems");
  }

  function syncBriefFromDom(project) {
    const b = project.brief;
    b.title = document.getElementById("brief-title").value.trim() || project.name;
    b.overview = document.getElementById("brief-overview").value.trim();
    b.objectives = document.getElementById("brief-objectives").value.trim() || "To be confirmed";
    b.constraints = document.getElementById("brief-constraints").value.trim() || "To be confirmed";
    b.deliverables = document.getElementById("brief-deliverables").value.trim() || "To be confirmed";
    b.features = document.getElementById("brief-features").value.trim() || "To be confirmed";
    b.deadline = document.getElementById("brief-deadline").value.trim() || "To be confirmed";
    b.budget = document.getElementById("brief-budget").value.trim() || "To be confirmed";
    b.revisions = document.getElementById("brief-revisions").value.trim() || "To be confirmed";
    b.responsibilities = document.getElementById("brief-responsibilities").value.trim() || "To be confirmed";
    b.acceptance = document.getElementById("brief-acceptance").value.trim() || "To be confirmed";
    b.hosting = document.getElementById("brief-hosting").value.trim() || "To be confirmed";

    ["confirmedItems", "unclearItems", "missingItems"].forEach((key) => {
      const inputs = document.querySelectorAll(`[data-brief-list="${key}"]`);
      if (inputs.length) {
        b[key] = Array.from(inputs)
          .map((inp) => inp.value.trim())
          .filter(Boolean);
      }
    });

    project.updatedAt = new Date().toISOString();
    saveProjects();
  }

  function formatBriefAsText(project) {
    const b = project.brief;
    const listText = (arr) => (arr && arr.length ? arr.map((x) => `- ${x}`).join("\n") : "- None");

    return [
      `PROJECT BRIEF: ${b.title}`,
      `Category: ${project.category}`,
      `Generated by BriefReady – The Living Brief`,
      "",
      "PROJECT OVERVIEW",
      b.overview,
      "",
      "OBJECTIVES",
      b.objectives,
      "",
      "CONFIRMED REQUIREMENTS (AGREED)",
      listText(b.confirmedItems),
      "",
      "UNCLEAR REQUIREMENTS (TO BE CONFIRMED)",
      listText(b.unclearItems),
      "",
      "MISSING REQUIREMENTS (TO BE CONFIRMED)",
      listText(b.missingItems),
      "",
      `DELIVERABLES: ${b.deliverables}`,
      `FEATURES: ${b.features}`,
      `CONSTRAINTS: ${b.constraints}`,
      `DEADLINE: ${b.deadline}`,
      `RESPONSIBILITIES: ${b.responsibilities}`,
      `BUDGET: ${b.budget}`,
      `REVISIONS: ${b.revisions}`,
      `ACCEPTANCE CRITERIA: ${b.acceptance}`,
      `HOSTING & DEPLOYMENT: ${b.hosting}`
    ].join("\n");
  }

  function printBriefAsPdf(project) {
    syncBriefFromDom(project);
    const b = project.brief;
    const listHtml = (arr) =>
      arr && arr.length ? `<ul>${arr.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul>` : "<p>None</p>";

    const sheet = document.getElementById("print-brief-sheet");
    sheet.innerHTML = `
      <div class="print-brief">
        <h1>${escapeHtml(b.title)}</h1>
        <p><strong>Category:</strong> ${escapeHtml(project.category)} &nbsp;|&nbsp; <strong>Date:</strong> ${formatDate(project.updatedAt)}</p>
        <h2>Project Overview</h2>
        <p>${escapeHtml(b.overview)}</p>
        <h2>Objectives</h2>
        <p>${escapeHtml(b.objectives)}</p>
        <h2>Confirmed Requirements (Agreed)</h2>
        ${listHtml(b.confirmedItems)}
        <h2>Unclear Requirements (To be confirmed)</h2>
        ${listHtml(b.unclearItems)}
        <h2>Missing Requirements (To be confirmed)</h2>
        ${listHtml(b.missingItems)}
        <div class="print-grid">
          <div><h2>Deliverables</h2><p>${escapeHtml(b.deliverables)}</p></div>
          <div><h2>Features</h2><p>${escapeHtml(b.features)}</p></div>
          <div><h2>Constraints</h2><p>${escapeHtml(b.constraints)}</p></div>
          <div><h2>Deadline</h2><p>${escapeHtml(b.deadline)}</p></div>
          <div><h2>Responsibilities</h2><p>${escapeHtml(b.responsibilities)}</p></div>
          <div><h2>Budget</h2><p>${escapeHtml(b.budget)}</p></div>
          <div><h2>Revisions</h2><p>${escapeHtml(b.revisions)}</p></div>
          <div><h2>Acceptance Criteria</h2><p>${escapeHtml(b.acceptance)}</p></div>
          <div><h2>Hosting &amp; Deployment</h2><p>${escapeHtml(b.hosting)}</p></div>
        </div>
      </div>
    `;

    window.print();
  }

  function renderQuestionsPanel(project) {
    const container = document.getElementById("client-questions-container");
    const questions = project.questions || [];
    const priorities = ["High", "Medium", "Low"];

    if (!questions.length) {
      container.innerHTML = `<p class="muted-text">No clarification questions remaining. Click "Regenerate Questions" if you added unclear items.</p>`;
      return;
    }

    container.innerHTML = priorities
      .map((prio) => {
        const group = questions.filter((q) => q.priority === prio);
        if (!group.length) return "";
        const pillCls = prio === "High" ? "status-unclear" : prio === "Medium" ? "status-missing" : "status-confirmed";
        return `
          <section class="priority-group">
            <h3><span class="status-pill ${pillCls}">${prio} Priority</span> (${group.length})</h3>
            <div class="questions-list">
              ${group
                .map(
                  (q) => `
                  <div class="question-row" data-q-id="${escapeHtml(q.id)}">
                    <input type="text" class="q-edit-input" value="${escapeHtml(q.text)}" aria-label="Edit client question">
                    <button type="button" class="btn btn-secondary btn-xs" data-copy-q="${escapeHtml(q.id)}">Copy</button>
                    <button type="button" class="btn btn-danger btn-xs" data-del-q="${escapeHtml(q.id)}">Delete</button>
                  </div>
                `
                )
                .join("")}
            </div>
          </section>
        `;
      })
      .join("");
  }

  /* -------------------- Settings & Create Defaults -------------------- */

  function syncCreateDefaults() {
    document.getElementById("input-redact-pii").checked = Boolean(state.settings.defaultRedactPii);
    document.getElementById("input-local-only").checked = Boolean(state.settings.offlineOnly);
  }

  function renderSettings() {
    document.getElementById("setting-default-redact").checked = Boolean(state.settings.defaultRedactPii);
    document.getElementById("setting-offline-mode").checked = Boolean(state.settings.offlineOnly);
    document.getElementById("setting-api-endpoint").value = state.settings.apiEndpoint || "/api/analyse";

    const listEl = document.getElementById("settings-custom-vague-list");
    const custom = state.settings.customVagueTerms || [];
    if (!custom.length) {
      listEl.innerHTML = `<span class="muted-text">No custom vague terms added yet.</span>`;
      return;
    }
    listEl.innerHTML = custom
      .map(
        (t, idx) => `
        <span class="tag-chip">
          ${escapeHtml(t.word)}
          <button type="button" data-del-custom-vague="${idx}" aria-label="Remove ${escapeHtml(t.word)}">✕</button>
        </span>
      `
      )
      .join("");
  }

  function downloadJsonFile(filename, dataObj) {
    const blob = new Blob([JSON.stringify(dataObj, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  /* -------------------- Event Wiring -------------------- */

  function bindEvents() {
    document.addEventListener("click", (e) => {
      const navBtn = e.target.closest("[data-nav]");
      if (navBtn) {
        navigateTo(navBtn.dataset.nav);
        return;
      }

      const openProjBtn = e.target.closest("[data-open-project]");
      if (openProjBtn) {
        state.activeProjectId = openProjBtn.dataset.openProject;
        state.selectedReqId = null;
        state.reqFilter = "ALL";
        switchWorkspaceTab("highlights");
        navigateTo("workspace");
        return;
      }

      const delProjBtn = e.target.closest("[data-delete-project]");
      if (delProjBtn) {
        const id = delProjBtn.dataset.deleteProject;
        const proj = state.projects.find((p) => p.id === id);
        if (proj && confirm(`Delete "${proj.name}"? This cannot be undone.`)) {
          state.projects = state.projects.filter((p) => p.id !== id);
          if (state.activeProjectId === id) state.activeProjectId = null;
          saveProjects();
          if (state.activeView === "dashboard") renderDashboard();
          if (state.activeView === "saved") renderSavedProjects();
          showToast("Project deleted.");
        }
        return;
      }

      const hlSpan = e.target.closest("[data-hl-reqs]");
      if (hlSpan) {
        const ids = hlSpan.dataset.hlReqs.split(",").filter(Boolean);
        if (ids.length) {
          state.reqFilter = "ALL";
          state.selectedReqId = ids[0];
          const project = getActiveProject();
          if (project) {
            renderHighlightsPanel(project);
            renderRequirementsPanel(project);
            const card = document.getElementById(`req-card-${ids[0]}`);
            if (card) card.scrollIntoView({ behavior: "smooth", block: "nearest" });
          }
        }
        return;
      }

      const gapChip = e.target.closest("[data-jump-req]");
      if (gapChip) {
        const reqId = gapChip.dataset.jumpReq;
        state.reqFilter = "ALL";
        state.selectedReqId = reqId;
        const project = getActiveProject();
        if (project) {
          renderHighlightsPanel(project);
          renderRequirementsPanel(project);
          const card = document.getElementById(`req-card-${reqId}`);
          if (card) card.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
        return;
      }

      const reqCard = e.target.closest("[data-req-card]");
      if (reqCard) {
        state.selectedReqId = reqCard.dataset.reqCard;
        const project = getActiveProject();
        if (project) {
          renderHighlightsPanel(project);
          renderRequirementsPanel(project);
        }
        return;
      }

      const filterBtn = e.target.closest("[data-req-filter]");
      if (filterBtn) {
        state.reqFilter = filterBtn.dataset.reqFilter;
        const project = getActiveProject();
        if (project) renderRequirementsPanel(project);
        return;
      }

      const wsTab = e.target.closest("[data-ws-tab]");
      if (wsTab) {
        switchWorkspaceTab(wsTab.dataset.wsTab);
        return;
      }

      const copyTextBtn = e.target.closest("[data-copy-text]");
      if (copyTextBtn) {
        copyToClipboard(copyTextBtn.dataset.copyText, "Question copied!");
        return;
      }

      const delChkBtn = e.target.closest("[data-del-chk]");
      if (delChkBtn) {
        const project = getActiveProject();
        if (project) {
          project.checklist = project.checklist.filter((c) => c.id !== delChkBtn.dataset.delChk);
          saveProjects();
          renderChecklistPanel(project);
        }
        return;
      }

      const addBriefBtn = e.target.closest("[data-add-brief-item]");
      if (addBriefBtn) {
        const project = getActiveProject();
        if (!project) return;
        syncBriefFromDom(project);
        const map = { confirmed: "confirmedItems", unclear: "unclearItems", missing: "missingItems" };
        const key = map[addBriefBtn.dataset.addBriefItem];
        const placeholder = key === "confirmedItems" ? "New agreed requirement" : "New item — To be confirmed";
        project.brief[key].push(placeholder);
        saveProjects();
        renderBriefPanel(project);
        return;
      }

      const delBriefBtn = e.target.closest("[data-del-brief-item]");
      if (delBriefBtn) {
        const project = getActiveProject();
        if (!project) return;
        syncBriefFromDom(project);
        const key = delBriefBtn.dataset.delBriefItem;
        const idx = Number(delBriefBtn.dataset.briefIdx);
        project.brief[key].splice(idx, 1);
        saveProjects();
        renderBriefPanel(project);
        return;
      }

      const copyQBtn = e.target.closest("[data-copy-q]");
      if (copyQBtn) {
        const project = getActiveProject();
        const q = project?.questions.find((item) => item.id === copyQBtn.dataset.copyQ);
        if (q) copyToClipboard(q.text, "Question copied!");
        return;
      }

      const delQBtn = e.target.closest("[data-del-q]");
      if (delQBtn) {
        const project = getActiveProject();
        if (project) {
          project.questions = project.questions.filter((item) => item.id !== delQBtn.dataset.delQ);
          saveProjects();
          renderQuestionsPanel(project);
          document.getElementById("count-questions-tab").textContent = String(project.questions.length);
          showToast("Question removed.");
        }
        return;
      }

      const delVagueBtn = e.target.closest("[data-del-custom-vague]");
      if (delVagueBtn) {
        const idx = Number(delVagueBtn.dataset.delCustomVague);
        state.settings.customVagueTerms.splice(idx, 1);
        saveSettings();
        renderSettings();
        showToast("Custom vague term removed.");
      }
    });

    document.getElementById("mobile-menu-toggle").addEventListener("click", () => {
      const nav = document.getElementById("main-nav");
      const btn = document.getElementById("mobile-menu-toggle");
      const open = nav.classList.toggle("open");
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    });

    document.getElementById("btn-see-how").addEventListener("click", () => {
      document.getElementById("how-it-works").scrollIntoView({ behavior: "smooth" });
    });

    const openDemo = () => {
      let demo = state.projects.find((p) => p.isDemo);
      if (!demo) {
        demo = createDemoProject();
        state.projects.unshift(demo);
        saveProjects();
      }
      state.activeProjectId = demo.id;
      state.selectedReqId = null;
      state.reqFilter = "ALL";
      switchWorkspaceTab("highlights");
      navigateTo("workspace");
    };

    document.getElementById("btn-open-demo-landing").addEventListener("click", openDemo);
    document.getElementById("btn-load-demo-dash").addEventListener("click", () => {
      openDemo();
      showToast("Demonstration project opened.");
    });

    const reqInput = document.getElementById("input-client-request");
    const charCount = document.getElementById("request-char-count");
    reqInput.addEventListener("input", () => {
      charCount.textContent = `${reqInput.value.length} characters`;
    });

    document.getElementById("btn-example-request").addEventListener("click", () => {
      const nameInp = document.getElementById("input-project-name");
      if (!nameInp.value.trim()) nameInp.value = "Website with Login & Payments";
      reqInput.value = "Build a modern website quickly with a login system and payment integration.";
      charCount.textContent = `${reqInput.value.length} characters`;
    });

    document.getElementById("btn-clear-request").addEventListener("click", () => {
      document.getElementById("input-project-name").value = "";
      reqInput.value = "";
      charCount.textContent = "0 characters";
      document.getElementById("create-error-box").classList.add("hidden");
    });

    document.getElementById("create-brief-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const errorBox = document.getElementById("create-error-box");
      errorBox.classList.add("hidden");

      const name = document.getElementById("input-project-name").value.trim();
      const category = document.getElementById("input-project-category").value;
      const rawRequest = reqInput.value.trim();
      const redactPii = document.getElementById("input-redact-pii").checked;
      const localOnly = document.getElementById("input-local-only").checked;

      if (!name) {
        errorBox.textContent = "Please enter a project name.";
        errorBox.classList.remove("hidden");
        return;
      }
      if (rawRequest.length < 10) {
        errorBox.textContent = "Please paste the client's original request (at least 10 characters).";
        errorBox.classList.remove("hidden");
        return;
      }

      const btn = document.getElementById("btn-analyse-request");
      const btnText = document.getElementById("analyse-btn-text");
      btn.disabled = true;
      btnText.textContent = "Analysing & Verifying...";

      try {
        const project = await runAnalysisPipeline({ name, category, rawRequest, redactPii, localOnly });
        state.activeProjectId = project.id;
        state.selectedReqId = null;
        state.reqFilter = "ALL";
        switchWorkspaceTab("highlights");
        navigateTo("workspace");
        showToast("Analysis complete and quotes verified.");
      } finally {
        btn.disabled = false;
        btnText.textContent = "Analyse Request";
      }
    });

    document.getElementById("btn-ws-save").addEventListener("click", () => {
      const project = getActiveProject();
      if (!project) return;
      syncBriefFromDom(project);
      showToast("Project saved to browser storage.");
    });

    document.getElementById("btn-ws-export-json").addEventListener("click", () => {
      const project = getActiveProject();
      if (!project) return;
      syncBriefFromDom(project);
      const slug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
      downloadJsonFile(`${slug || "briefready-project"}.json`, project);
      showToast("Project exported as JSON.");
    });

    document.getElementById("ws-add-vague-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const word = document.getElementById("ws-new-vague-term").value.trim();
      const why = document.getElementById("ws-new-vague-reason").value.trim();
      if (!word) return;

      state.settings.customVagueTerms.push({
        word,
        why: why || "Custom flagged subjective term requiring measurable definition.",
        clarify: "Concrete acceptance criteria or examples.",
        question: `Could you clarify what "${word}" means specifically for this project?`
      });
      saveSettings();

      const project = getActiveProject();
      if (project) {
        project.vagueTerms = detectVagueTerms(project.originalRequest);
        saveProjects();
        renderVagueTermsPanel(project);
        document.getElementById("count-vague-tab").textContent = String(project.vagueTerms.length);
      }
      e.target.reset();
      showToast(`Added "${word}" and re-scanned request.`);
    });

    document.getElementById("chk-unresolved-only").addEventListener("change", (e) => {
      state.unresolvedOnly = e.target.checked;
      const project = getActiveProject();
      if (project) renderChecklistPanel(project);
    });

    document.getElementById("ws-add-checklist-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const label = document.getElementById("ws-new-checklist-label").value.trim();
      const project = getActiveProject();
      if (!label || !project) return;

      project.checklist.push({
        id: uid("chk"),
        key: uid("custom"),
        label,
        clientStatus: "MISSING",
        value: "Not stated",
        notes: "",
        flaggedForReview: true,
        internalReviewDone: false,
        isCustom: true
      });
      saveProjects();
      renderChecklistPanel(project);
      e.target.reset();
      showToast("Checklist item added.");
    });

    document.getElementById("decision-checklist-container").addEventListener("change", (e) => {
      const row = e.target.closest("[data-chk-id]");
      const project = getActiveProject();
      if (!row || !project) return;
      const item = project.checklist.find((c) => c.id === row.dataset.chkId);
      if (!item) return;

      if (e.target.classList.contains("chk-value-input")) item.value = e.target.value;
      if (e.target.classList.contains("chk-flag-input")) item.flaggedForReview = e.target.checked;
      if (e.target.classList.contains("chk-review-input")) item.internalReviewDone = e.target.checked;

      project.updatedAt = new Date().toISOString();
      saveProjects();
      renderChecklistPanel(project);
    });

    document.getElementById("editable-brief-form").addEventListener("input", () => {
      const project = getActiveProject();
      if (project) syncBriefFromDom(project);
    });

    document.getElementById("btn-save-brief").addEventListener("click", () => {
      const project = getActiveProject();
      if (!project) return;
      syncBriefFromDom(project);
      showToast("Brief changes saved.");
    });

    document.getElementById("btn-copy-brief").addEventListener("click", () => {
      const project = getActiveProject();
      if (!project) return;
      syncBriefFromDom(project);
      copyToClipboard(formatBriefAsText(project), "Full project brief copied!");
    });

    document.getElementById("btn-download-pdf").addEventListener("click", () => {
      const project = getActiveProject();
      if (!project) return;
      printBriefAsPdf(project);
    });

    document.getElementById("client-questions-container").addEventListener("input", (e) => {
      if (!e.target.classList.contains("q-edit-input")) return;
      const row = e.target.closest("[data-q-id]");
      const project = getActiveProject();
      const q = project?.questions.find((item) => item.id === row.dataset.qId);
      if (q) {
        q.text = e.target.value;
        saveProjects();
      }
    });

    document.getElementById("btn-copy-all-questions").addEventListener("click", () => {
      const project = getActiveProject();
      if (!project || !project.questions.length) return;
      const text = project.questions.map((q, i) => `${i + 1}. [${q.priority}] ${q.text}`).join("\n");
      copyToClipboard(text, "All prioritised questions copied!");
    });

    document.getElementById("btn-regenerate-questions").addEventListener("click", () => {
      const project = getActiveProject();
      if (!project) return;
      project.questions = generateClientQuestions(project.requirements, project.vagueTerms);
      saveProjects();
      renderQuestionsPanel(project);
      document.getElementById("count-questions-tab").textContent = String(project.questions.length);
      showToast("Client questions regenerated from unclear & missing items.");
    });

    document.getElementById("saved-search-input").addEventListener("input", renderSavedProjects);

    document.getElementById("btn-export-all-json").addEventListener("click", () => {
      downloadJsonFile("briefready-all-projects.json", state.projects);
      showToast("Exported all saved projects.");
    });

    document.getElementById("input-import-json").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          const list = Array.isArray(parsed) ? parsed : [parsed];
          let importedCount = 0;
          list.forEach((item) => {
            if (item && item.name && item.originalRequest && Array.isArray(item.requirements)) {
              const cloned = { ...item, id: uid("proj") };
              state.projects.unshift(cloned);
              importedCount += 1;
            }
          });
          if (importedCount === 0) {
            showToast("No valid BriefReady project data found in file.");
          } else {
            saveProjects();
            renderSavedProjects();
            showToast(`Imported ${importedCount} project(s).`);
          }
        } catch {
          showToast("Invalid JSON file.");
        }
        e.target.value = "";
      };
      reader.readAsText(file);
    });

    document.getElementById("btn-save-settings").addEventListener("click", () => {
      state.settings.defaultRedactPii = document.getElementById("setting-default-redact").checked;
      state.settings.offlineOnly = document.getElementById("setting-offline-mode").checked;
      state.settings.apiEndpoint = document.getElementById("setting-api-endpoint").value.trim() || "/api/analyse";
      saveSettings();
      showToast("Settings saved.");
    });

    document.getElementById("settings-vague-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const word = document.getElementById("settings-vague-word").value.trim();
      const why = document.getElementById("settings-vague-why").value.trim();
      const question = document.getElementById("settings-vague-question").value.trim();
      if (!word) return;

      state.settings.customVagueTerms.push({
        word,
        why: why || "Custom vague term lacking objective criteria.",
        clarify: "Measurable requirement or example.",
        question: question || `Could you define "${word}" in concrete terms?`
      });
      saveSettings();
      renderSettings();
      e.target.reset();
      showToast(`Custom vague term "${word}" added.`);
    });

    document.getElementById("btn-settings-export").addEventListener("click", () => {
      downloadJsonFile("briefready-backup.json", state.projects);
      showToast("Backup exported.");
    });

    document.getElementById("btn-settings-restore-demo").addEventListener("click", () => {
      if (!state.projects.some((p) => p.isDemo)) {
        state.projects.unshift(createDemoProject());
        saveProjects();
        showToast("Demonstration project restored.");
      } else {
        showToast("Demonstration project is already present.");
      }
    });

    document.getElementById("btn-settings-clear-all").addEventListener("click", () => {
      if (confirm("Delete ALL saved projects and custom settings from this browser?")) {
        state.projects = [];
        state.activeProjectId = null;
        saveProjects();
        showToast("All saved projects cleared.");
      }
    });
  }

  /* -------------------- Bootstrap -------------------- */

  function init() {
    loadStorage();
    bindEvents();
    navigateTo("landing");
  }

  document.addEventListener("DOMContentLoaded", init);
})();