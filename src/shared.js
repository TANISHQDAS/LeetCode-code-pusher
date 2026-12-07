export const LANG_EXTENSIONS = {
  bash: "sh",
  c: "c",
  cpp: "cpp",
  csharp: "cs",
  dart: "dart",
  elixir: "ex",
  erlang: "erl",
  golang: "go",
  java: "java",
  javascript: "js",
  kotlin: "kt",
  mssql: "sql",
  mysql: "sql",
  oraclesql: "sql",
  pandas: "py",
  php: "php",
  postgresql: "sql",
  python: "py",
  python3: "py",
  pythondata: "py",
  racket: "rkt",
  ruby: "rb",
  rust: "rs",
  scala: "scala",
  swift: "swift",
  typescript: "ts"
};

export function getExtension(lang) {
  if (!lang || typeof lang !== "string") return "txt";
  const normalized = lang.trim().toLowerCase();
  return LANG_EXTENSIONS[normalized] || "txt";
}

export function sanitizeSegment(value) {
  return String(value || "")
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function sanitizeBasePath(basePath) {
  return String(basePath || "")
    .split("/")
    .map((seg) => seg.trim())
    .filter((seg) => seg && seg !== "." && seg !== "..")
    .map((seg) => sanitizeSegment(seg))
    .filter((seg) => seg && seg !== "." && seg !== "..");
}

export function isValidGitHubOwnerOrRepo(value) {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed === "." || trimmed === ".." || trimmed.length > 100) {
    return false;
  }
  return /^[a-zA-Z0-9._-]+$/.test(trimmed);
}

export function isValidGitBranch(branch) {
  if (typeof branch !== "string") return false;
  const trimmed = branch.trim();
  if (!trimmed || trimmed.length > 120) return false;
  if (trimmed.startsWith("/") || trimmed.endsWith("/") || trimmed.includes("..")) {
    return false;
  }
  return !/[\x00-\x1f\s~^:?*\[\\]/.test(trimmed);
}

export function isSafeGitHubUrl(rawUrl) {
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

export function padQuestionId(questionFrontendId) {
  const raw = String(questionFrontendId || "").trim();
  if (!raw) return "0000";
  if (/^\d+$/.test(raw)) {
    return raw.padStart(4, "0");
  }
  const safe = sanitizeSegment(raw);
  return safe && safe !== "." && safe !== ".." ? safe : "0000";
}

export function buildSubmissionPaths(submission, settings = {}) {
  const {
    basePath = "",
    folderStyle = "problem-folder"
  } = settings;

  const baseSegments = sanitizeBasePath(basePath);
  const idPart = padQuestionId(submission.questionFrontendId);
  const slugPart = sanitizeSegment(submission.titleSlug || submission.slug || "solution") || "solution";
  const baseName = `${idPart}-${slugPart}`;
  const ext = getExtension(submission.lang);
  const codeFileName = `${baseName}.${ext}`;

  const dirParts = [...baseSegments];

  if (folderStyle === "difficulty-folder") {
    const diff = sanitizeSegment(submission.difficulty || "Unknown") || "Unknown";
    dirParts.push(diff, baseName);
  } else if (folderStyle !== "flat") {
    dirParts.push(baseName);
  }

  const prefix = dirParts.length > 0 ? `${dirParts.join("/")}/` : "";
  const codePath = `${prefix}${codeFileName}`;
  const readmePath = folderStyle === "flat" ? null : `${prefix}README.md`;

  return {
    codePath,
    readmePath,
    problemFolderName: baseName
  };
}

export function buildCommitMessage(submission) {
  const id = submission.questionFrontendId ? `${submission.questionFrontendId}. ` : "";
  const title = submission.title || submission.titleSlug || submission.slug || "LeetCode Solution";
  const lang = submission.prettyLang || submission.lang || "Code";
  const status = submission.statusMsg || (submission.accepted ? "Accepted" : "Submission");

  const metrics = [];
  if (submission.runtime) {
    const rtPct =
      typeof submission.runtimePercentile === "number"
        ? ` (${submission.runtimePercentile.toFixed(1)}%)`
        : "";
    metrics.push(`Runtime: ${submission.runtime}${rtPct}`);
  }
  if (submission.memory) {
    const memPct =
      typeof submission.memoryPercentile === "number"
        ? ` (${submission.memoryPercentile.toFixed(1)}%)`
        : "";
    metrics.push(`Memory: ${submission.memory}${memPct}`);
  }

  const suffix = metrics.length > 0 ? ` - ${metrics.join(", ")}` : "";
  return `${status}: ${id}${title} [${lang}]${suffix}`;
}

export function stripHtmlToMarkdown(html) {
  if (!html || typeof html !== "string") return "";
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (_, inner) => `\n\`\`\`\n${inner.replace(/<[^>]+>/g, "")}\n\`\`\`\n`)
    .replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_, inner) => `\`${inner.replace(/<[^>]+>/g, "")}\``)
    .replace(/<strong[^>]*>([\s\S]*?)<\/strong>/gi, "**$1**")
    .replace(/<b[^>]*>([\s\S]*?)<\/b>/gi, "**$1**")
    .replace(/<em[^>]*>([\s\S]*?)<\/em>/gi, "*$1*")
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, "- $1\n")
    .replace(/<\/(p|div|h[1-6]|ul|ol)>/gi, "\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function buildReadmeMarkdown(submission) {
  const idPrefix = submission.questionFrontendId ? `${submission.questionFrontendId}. ` : "";
  const title = submission.title || submission.titleSlug || submission.slug || "LeetCode Problem";
  const rawSlug = submission.titleSlug || submission.slug || "";
  const safeSlug = /^[a-z0-9-]+$/i.test(rawSlug) ? rawSlug : "";
  const url = safeSlug ? `https://leetcode.com/problems/${safeSlug}/` : "https://leetcode.com/";
  const difficulty = submission.difficulty || "Unknown";
  const tags = Array.isArray(submission.topicTags) && submission.topicTags.length > 0
    ? submission.topicTags.map((t) => `\`${t}\``).join(", ")
    : "None";

  const lines = [
    `# [${idPrefix}${title}](${url})`,
    "",
    `**Difficulty:** ${difficulty}  `,
    `**Topics:** ${tags}`,
    ""
  ];

  if (submission.contentHtml) {
    lines.push("## Problem Description", "", stripHtmlToMarkdown(submission.contentHtml), "");
  }

  return lines.join("\n");
}

export function encodeBase64Utf8(text) {
  const bytes = new TextEncoder().encode(String(text ?? ""));
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}
