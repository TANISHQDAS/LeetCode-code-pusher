import { sanitizeContestSlug } from "./contest.js";

const MAX_CODE_CHARS = 512 * 1024;
const MAX_HTML_CHARS = 512 * 1024;

export function isLeetCodeOriginUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" && parsed.hostname === "leetcode.com";
  } catch {
    return false;
  }
}

export function isTrustedExtensionPageSender(sender, extensionId, extensionBaseUrl) {
  if (!sender || sender.id !== extensionId) return false;
  if (sender.tab) return false;
  return typeof sender.url === "string" && sender.url.startsWith(extensionBaseUrl);
}

export function isTrustedContentScriptSender(sender, extensionId) {
  if (!sender || sender.id !== extensionId) return false;
  if (!sender.tab) return false;
  return isLeetCodeOriginUrl(sender.url);
}

function boundStr(val, maxLen = 200) {
  if (typeof val !== "string") return "";
  return val.slice(0, maxLen);
}

export function validateAndNormalizeSubmissionPayload(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }

  const slug = boundStr(raw.slug || raw.titleSlug, 160).trim();
  const titleSlug = boundStr(raw.titleSlug || raw.slug, 160).trim();
  if (slug && !/^[a-z0-9-]+$/i.test(slug)) {
    return null;
  }
  if (titleSlug && !/^[a-z0-9-]+$/i.test(titleSlug)) {
    return null;
  }

  const contestSlug = sanitizeContestSlug(raw.contestSlug || "");

  let contestInfo = null;
  if (raw.contestInfo && typeof raw.contestInfo === "object") {
    const cSlug = sanitizeContestSlug(raw.contestInfo.slug || contestSlug);
    if (
      cSlug &&
      typeof raw.contestInfo.endTimeMs === "number" &&
      Number.isFinite(raw.contestInfo.endTimeMs)
    ) {
      contestInfo = {
        slug: cSlug,
        title: boundStr(raw.contestInfo.title || cSlug, 160),
        startTimeMs:
          typeof raw.contestInfo.startTimeMs === "number" &&
          Number.isFinite(raw.contestInfo.startTimeMs)
            ? raw.contestInfo.startTimeMs
            : null,
        endTimeMs: raw.contestInfo.endTimeMs
      };
    }
  }

  const topicTags = Array.isArray(raw.topicTags)
    ? raw.topicTags.filter((t) => typeof t === "string").slice(0, 30).map((t) => t.slice(0, 80))
    : [];

  return {
    submissionId: boundStr(String(raw.submissionId ?? ""), 40).replace(/[^\d]/g, ""),
    accepted: Boolean(raw.accepted),
    statusCode: typeof raw.statusCode === "number" ? raw.statusCode : null,
    statusMsg: boundStr(raw.statusMsg, 60),
    contestSlug,
    contestInfo,
    slug,
    titleSlug,
    questionId: boundStr(String(raw.questionId ?? ""), 40),
    questionFrontendId: boundStr(String(raw.questionFrontendId ?? ""), 40),
    title: boundStr(raw.title, 200),
    difficulty: ["Easy", "Medium", "Hard"].includes(raw.difficulty) ? raw.difficulty : "",
    contentHtml: boundStr(raw.contentHtml, MAX_HTML_CHARS),
    topicTags,
    lang: boundStr(raw.lang, 40),
    prettyLang: boundStr(raw.prettyLang, 60),
    code: boundStr(raw.code, MAX_CODE_CHARS),
    runtime: boundStr(raw.runtime, 40),
    runtimePercentile:
      typeof raw.runtimePercentile === "number" && Number.isFinite(raw.runtimePercentile)
        ? raw.runtimePercentile
        : null,
    memory: boundStr(raw.memory, 40),
    memoryPercentile:
      typeof raw.memoryPercentile === "number" && Number.isFinite(raw.memoryPercentile)
        ? raw.memoryPercentile
        : null,
    timestamp:
      typeof raw.timestamp === "number" && Number.isFinite(raw.timestamp)
        ? raw.timestamp
        : Date.now()
  };
}
