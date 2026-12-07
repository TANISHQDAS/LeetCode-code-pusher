(() => {
  const GRAPHQL_URL = "https://leetcode.com/graphql";
  const LEETCODE_ORIGIN = "https://leetcode.com";
  const TOAST_HOST_ID = "lc-to-github-toast-host";

  const QUESTION_QUERY = `
    query questionData($titleSlug: String!) {
      question(titleSlug: $titleSlug) {
        questionId
        questionFrontendId
        title
        titleSlug
        difficulty
        content
        topicTags {
          name
        }
      }
    }
  `;

  const SUBMISSION_DETAILS_QUERY = `
    query submissionDetails($submissionId: Int!) {
      submissionDetails(submissionId: $submissionId) {
        code
        runtimeDisplay
        runtimePercentile
        memoryDisplay
        memoryPercentile
        lang {
          name
          verboseName
        }
        question {
          questionId
          questionFrontendId
          title
          titleSlug
          difficulty
          content
          topicTags {
            name
          }
        }
      }
    }
  `;

  let toastTimer = null;

  function isSafeGitHubUrl(rawUrl) {
    if (typeof rawUrl !== "string" || !rawUrl) return false;
    try {
      const parsed = new URL(rawUrl);
      return (
        parsed.protocol === "https:" &&
        (parsed.hostname === "github.com" || parsed.hostname.endsWith(".github.com"))
      );
    } catch {
      return false;
    }
  }

  function ensureToastContainer() {
    let host = document.getElementById(TOAST_HOST_ID);
    if (host) return host.shadowRoot;

    host = document.createElement("div");
    host.id = TOAST_HOST_ID;
    host.style.position = "fixed";
    host.style.right = "20px";
    host.style.bottom = "20px";
    host.style.zIndex = "2147483647";
    host.style.fontFamily =
      '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

    const shadow = host.attachShadow({ mode: "open" });

    const styleEl = document.createElement("style");
    styleEl.textContent = `
      .toast {
        min-width: 270px;
        max-width: 370px;
        background: #161b22;
        color: #f0f6fc;
        border: 1px solid #30363d;
        border-radius: 10px;
        padding: 12px 14px;
        box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
        display: flex;
        flex-direction: column;
        gap: 6px;
        font-size: 13px;
        line-height: 1.4;
        opacity: 0;
        transform: translateY(8px);
        transition: opacity 0.2s ease, transform 0.2s ease;
      }
      .toast.visible { opacity: 1; transform: translateY(0); }
      .toast.success { border-color: #238636; }
      .toast.queued { border-color: #d29922; }
      .toast.error { border-color: #da3633; }
      .header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-weight: 600;
        gap: 8px;
      }
      .badge {
        font-size: 11px;
        padding: 2px 7px;
        border-radius: 999px;
        background: #21262d;
        color: #8b949e;
      }
      .toast.success .badge { background: rgba(35, 134, 54, 0.22); color: #3fb950; }
      .toast.queued .badge { background: rgba(210, 153, 34, 0.22); color: #e3b341; }
      .toast.error .badge { background: rgba(218, 54, 51, 0.22); color: #f85149; }
      .msg { color: #c9d1d9; word-break: break-word; }
      a { color: #58a6ff; text-decoration: none; font-weight: 500; font-size: 12px; }
      a:hover { text-decoration: underline; }
    `;

    const toastEl = document.createElement("div");
    toastEl.className = "toast";
    toastEl.setAttribute("role", "status");
    toastEl.setAttribute("aria-live", "polite");

    const headerEl = document.createElement("div");
    headerEl.className = "header";
    const titleSpan = document.createElement("span");
    titleSpan.textContent = "LeetCode to GitHub";
    const badgeSpan = document.createElement("span");
    badgeSpan.className = "badge";
    badgeSpan.textContent = "Syncing";
    headerEl.append(titleSpan, badgeSpan);

    const msgEl = document.createElement("div");
    msgEl.className = "msg";

    const linkRow = document.createElement("div");
    linkRow.className = "link-row";

    toastEl.append(headerEl, msgEl, linkRow);
    shadow.append(styleEl, toastEl);
    (document.body || document.documentElement).appendChild(host);
    return shadow;
  }

  function showToast({ status = "info", badge = "Syncing", text = "", url = "", linkLabel = "" }) {
    const shadow = ensureToastContainer();
    const toast = shadow.querySelector(".toast");
    const badgeEl = shadow.querySelector(".badge");
    const msgEl = shadow.querySelector(".msg");
    const linkRow = shadow.querySelector(".link-row");

    toast.className = `toast visible ${status}`;
    badgeEl.textContent = badge;
    msgEl.textContent = text;
    linkRow.replaceChildren();

    if (isSafeGitHubUrl(url)) {
      const a = document.createElement("a");
      a.href = url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = linkLabel || "View on GitHub →";
      linkRow.appendChild(a);
    }

    if (toastTimer) {
      clearTimeout(toastTimer);
    }
    if (status !== "info") {
      toastTimer = setTimeout(() => {
        toast.classList.remove("visible");
      }, 7000);
    }
  }

  async function graphqlFetch(query, variables) {
    try {
      const res = await fetch(GRAPHQL_URL, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ query, variables })
      });
      if (!res.ok) return null;
      const json = await res.json();
      return json?.data || null;
    } catch {
      return null;
    }
  }

  async function fetchContestInfo(contestSlug) {
    if (typeof contestSlug !== "string" || !/^[a-z0-9-]+$/i.test(contestSlug)) {
      return null;
    }
    try {
      const res = await fetch(
        `https://leetcode.com/contest/api/info/${encodeURIComponent(contestSlug)}/`,
        { credentials: "include" }
      );
      if (!res.ok) return null;
      const data = await res.json();
      const contest = data?.contest;
      if (!contest || typeof contest.start_time !== "number" || typeof contest.duration !== "number") {
        return null;
      }
      return {
        slug: contestSlug,
        title: typeof contest.title === "string" && contest.title ? contest.title : contestSlug,
        startTimeMs: contest.start_time * 1000,
        endTimeMs: (contest.start_time + contest.duration) * 1000
      };
    } catch {
      return null;
    }
  }

  async function enrichSubmission(payload) {
    const enriched = { ...payload };

    if (!enriched.code || !enriched.slug) {
      const subId = Number(enriched.submissionId);
      if (Number.isInteger(subId) && subId > 0) {
        const subData = await graphqlFetch(SUBMISSION_DETAILS_QUERY, {
          submissionId: subId
        });
        const details = subData?.submissionDetails;
        if (details) {
          enriched.code = enriched.code || details.code || "";
          enriched.lang = enriched.lang || details.lang?.name || "";
          enriched.prettyLang = enriched.prettyLang || details.lang?.verboseName || "";
          enriched.runtime = enriched.runtime || details.runtimeDisplay || "";
          enriched.runtimePercentile =
            enriched.runtimePercentile ?? details.runtimePercentile ?? null;
          enriched.memory = enriched.memory || details.memoryDisplay || "";
          enriched.memoryPercentile =
            enriched.memoryPercentile ?? details.memoryPercentile ?? null;
          if (details.question) {
            enriched.questionId = enriched.questionId || details.question.questionId;
            enriched.questionFrontendId = details.question.questionFrontendId;
            enriched.title = details.question.title;
            enriched.titleSlug = details.question.titleSlug;
            enriched.slug = enriched.slug || details.question.titleSlug;
            enriched.difficulty = details.question.difficulty;
            enriched.contentHtml = details.question.content;
            enriched.topicTags = (details.question.topicTags || []).map((t) => t.name);
          }
        }
      }
    }

    if (enriched.slug && /^[a-z0-9-]+$/i.test(enriched.slug) && !enriched.title) {
      const qData = await graphqlFetch(QUESTION_QUERY, {
        titleSlug: enriched.slug
      });
      const q = qData?.question;
      if (q) {
        enriched.questionId = enriched.questionId || q.questionId;
        enriched.questionFrontendId = q.questionFrontendId;
        enriched.title = q.title;
        enriched.titleSlug = q.titleSlug;
        enriched.difficulty = q.difficulty;
        enriched.contentHtml = q.content;
        enriched.topicTags = (q.topicTags || []).map((t) => t.name);
      }
    }

    if (enriched.contestSlug) {
      enriched.contestInfo = await fetchContestInfo(enriched.contestSlug);
    }

    return enriched;
  }

  window.addEventListener("message", async (event) => {
    if (event.source !== window || event.origin !== LEETCODE_ORIGIN) return;
    const msg = event.data;
    if (!msg || msg.source !== "LC_TO_GH" || msg.type !== "SUBMISSION_RESULT") {
      return;
    }

    const payload = msg.payload;
    if (!payload || typeof payload !== "object") return;

    try {
      const prefs = await chrome.runtime.sendMessage({ type: "GET_SYNC_PREFS" });
      if (!prefs?.ok) return;

      const onlyAccepted = prefs.onlyAccepted !== false;
      if (onlyAccepted && !payload.accepted) {
        return;
      }

      if (prefs.configured) {
        showToast({
          status: "info",
          badge: payload.contestSlug ? "Contest Check" : "Uploading",
          text: payload.contestSlug
            ? `Checking ${payload.contestSlug} status for ${payload.slug || "solution"}...`
            : `Syncing ${payload.slug || "solution"} to ${prefs.repoFullName}...`
        });
      }

      const enriched = await enrichSubmission(payload);
      const response = await chrome.runtime.sendMessage({
        type: "UPLOAD_SUBMISSION",
        payload: enriched
      });

      if (response?.queued) {
        const endStr = response.contestEndMs
          ? new Date(response.contestEndMs).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit"
            })
          : "contest end";
        showToast({
          status: "queued",
          badge: "Queued",
          text: `Contest in progress (${response.contestTitle || enriched.contestSlug}). Held until after ${endStr} to respect contest rules.`
        });
      } else if (response?.ok) {
        showToast({
          status: "success",
          badge: "Synced",
          text: `Committed ${response.path}`,
          url: response.url,
          linkLabel: `View on GitHub (${response.repo}) →`
        });
      } else if (!response?.skipped) {
        showToast({
          status: "error",
          badge: "Failed",
          text: response?.reason || "Failed to upload submission to GitHub."
        });
      }
    } catch (err) {
      showToast({
        status: "error",
        badge: "Error",
        text: err?.message || "Unexpected error while syncing to GitHub."
      });
    }
  });
})();
