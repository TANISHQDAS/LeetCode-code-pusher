import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  buildCommitMessage,
  buildReadmeMarkdown,
  buildSubmissionPaths,
  encodeBase64Utf8,
  getExtension,
  isSafeGitHubUrl,
  isValidGitBranch,
  isValidGitHubOwnerOrRepo,
  padQuestionId,
  sanitizeBasePath,
  stripHtmlToMarkdown
} from "../src/shared.js";
import { getFileSha, upsertFile } from "../src/github.js";
import {
  computeStatsSummary,
  createEmptyStats,
  getLocalDateKey,
  recordSolveStats
} from "../src/stats.js";
import {
  extractContestSlugFromPath,
  fetchContestSchedule,
  isContestActive,
  partitionPendingQueue,
  upsertPendingContestItem
} from "../src/contest.js";
import {
  isLeetCodeOriginUrl,
  isTrustedContentScriptSender,
  isTrustedExtensionPageSender,
  validateAndNormalizeSubmissionPayload
} from "../src/security.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

test("manifest.json is valid MV3 with strict CSP and existing assets", () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(rootDir, "manifest.json"), "utf8")
  );
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.minimum_chrome_version, "111");
  assert.ok(manifest.permissions.includes("storage"));
  assert.ok(manifest.permissions.includes("alarms"));
  assert.match(manifest.content_security_policy.extension_pages, /script-src 'self'/);
  assert.match(manifest.content_security_policy.extension_pages, /object-src 'none'/);
  assert.ok(fs.existsSync(path.join(rootDir, manifest.background.service_worker)));
  assert.ok(fs.existsSync(path.join(rootDir, manifest.action.default_popup)));
  for (const iconPath of Object.values(manifest.icons)) {
    assert.ok(fs.existsSync(path.join(rootDir, iconPath)), `Missing icon: ${iconPath}`);
  }
  for (const cs of manifest.content_scripts) {
    for (const jsFile of cs.js) {
      assert.ok(fs.existsSync(path.join(rootDir, jsFile)), `Missing script: ${jsFile}`);
    }
  }
});

test("src files contain no eval, new Function, localStorage, or innerHTML", () => {
  const srcDir = path.join(rootDir, "src");
  for (const file of fs.readdirSync(srcDir)) {
    const content = fs.readFileSync(path.join(srcDir, file), "utf8");
    assert.doesNotMatch(content, /\beval\s*\(/, `Found eval in ${file}`);
    assert.doesNotMatch(content, /new\s+Function\s*\(/, `Found new Function in ${file}`);
    assert.doesNotMatch(content, /\blocalStorage\b/, `Found localStorage in ${file}`);
    assert.doesNotMatch(content, /\.innerHTML\b/, `Found innerHTML in ${file}`);
  }
});

test("getExtension maps LeetCode languages accurately", () => {
  assert.equal(getExtension("python3"), "py");
  assert.equal(getExtension("cpp"), "cpp");
  assert.equal(getExtension("javascript"), "js");
  assert.equal(getExtension("typescript"), "ts");
  assert.equal(getExtension("golang"), "go");
  assert.equal(getExtension("mysql"), "sql");
  assert.equal(getExtension("unknownlang"), "txt");
});

test("padQuestionId pads numeric IDs and keeps non-numeric safe", () => {
  assert.equal(padQuestionId("1"), "0001");
  assert.equal(padQuestionId(42), "0042");
  assert.equal(padQuestionId("1234"), "1234");
  assert.equal(padQuestionId("LCR 001"), "LCR-001");
});

test("sanitizeBasePath and buildSubmissionPaths block path traversal", () => {
  assert.deepEqual(sanitizeBasePath("../../.github/workflows/"), [".github", "workflows"]);
  assert.deepEqual(sanitizeBasePath("./solutions//easy/"), ["solutions", "easy"]);

  const sub = {
    questionFrontendId: "1",
    titleSlug: "two-sum",
    difficulty: "Easy",
    lang: "python3"
  };

  assert.deepEqual(
    buildSubmissionPaths(sub, { folderStyle: "problem-folder", basePath: "../leetcode/." }),
    {
      codePath: "leetcode/0001-two-sum/0001-two-sum.py",
      readmePath: "leetcode/0001-two-sum/README.md",
      problemFolderName: "0001-two-sum"
    }
  );
});

test("GitHub validators reject unsafe owners, repos, branches, and URLs", () => {
  assert.equal(isValidGitHubOwnerOrRepo("octocat"), true);
  assert.equal(isValidGitHubOwnerOrRepo("my-repo_1.0"), true);
  assert.equal(isValidGitHubOwnerOrRepo(".."), false);
  assert.equal(isValidGitHubOwnerOrRepo("a/b"), false);

  assert.equal(isValidGitBranch("main"), true);
  assert.equal(isValidGitBranch("feat/leetcode"), true);
  assert.equal(isValidGitBranch("../evil"), false);
  assert.equal(isValidGitBranch("bad branch"), false);

  assert.equal(isSafeGitHubUrl("https://github.com/user/repo/blob/main/a.py"), true);
  assert.equal(isSafeGitHubUrl("javascript:alert(1)"), false);
  assert.equal(isSafeGitHubUrl("http://github.com/user/repo"), false);
  assert.equal(isSafeGitHubUrl("https://evil.example.com/user/repo"), false);
});

test("stripHtmlToMarkdown removes script and style blocks cleanly", () => {
  const dirty = '<p>Hello</p><script>alert(1)</script><style>body{}</style><p>World</p>';
  const clean = stripHtmlToMarkdown(dirty);
  assert.equal(clean, "Hello\n\nWorld");
});

test("buildCommitMessage and buildReadmeMarkdown format metadata", () => {
  const sub = {
    questionFrontendId: "1",
    title: "Two Sum",
    titleSlug: "two-sum",
    difficulty: "Easy",
    lang: "python3",
    prettyLang: "Python3",
    statusMsg: "Accepted",
    runtime: "42 ms",
    runtimePercentile: 95.24,
    memory: "17.6 MB",
    memoryPercentile: 70.12,
    topicTags: ["Array", "Hash Table"],
    contentHtml: "<p>Given an array of integers <code>nums</code>.</p>"
  };

  const msg = buildCommitMessage(sub);
  assert.equal(
    msg,
    "Accepted: 1. Two Sum [Python3] - Runtime: 42 ms (95.2%), Memory: 17.6 MB (70.1%)"
  );

  const md = buildReadmeMarkdown(sub);
  assert.match(md, /# \[1\. Two Sum\]\(https:\/\/leetcode\.com\/problems\/two-sum\/\)/);
  assert.match(md, /\*\*Difficulty:\*\* Easy/);
  assert.match(md, /`Array`, `Hash Table`/);
  assert.match(md, /Given an array of integers `nums`\./);
});

test("encodeBase64Utf8 handles Unicode strings properly", () => {
  const input = "// O(n) — Two Sum ✓ 🚀";
  const encoded = encodeBase64Utf8(input);
  const decoded = Buffer.from(encoded, "base64").toString("utf8");
  assert.equal(decoded, input);
});

test("upsertFile creates new file when 404 and updates existing file with sha", async () => {
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : null });
    if (init.method === "GET") {
      return new Response(JSON.stringify({ message: "Not Found" }), { status: 404 });
    }
    return new Response(
      JSON.stringify({ content: { html_url: "https://github.com/u/r/blob/main/a.py" } }),
      { status: 201 }
    );
  };

  const res = await upsertFile(
    "tok",
    {
      owner: "u",
      repo: "r",
      branch: "main",
      path: "0001-two-sum/0001-two-sum.py",
      content: "print(1)\n",
      message: "Add solution"
    },
    mockFetch
  );

  assert.equal(res.content.html_url, "https://github.com/u/r/blob/main/a.py");
  assert.equal(calls.length, 2);
  assert.equal(calls[0].method, "GET");
  assert.equal(calls[1].method, "PUT");
  assert.equal(calls[1].body.sha, undefined);
});

test("upsertFile retries once on 409 conflict and rejects invalid repo names", async () => {
  await assert.rejects(
    () =>
      upsertFile("tok", {
        owner: "../evil",
        repo: "r",
        branch: "main",
        path: "a.py",
        content: "pass",
        message: "msg"
      }),
    /Invalid GitHub owner or repository name/
  );

  let getCount = 0;
  let putCount = 0;
  const mockFetch = async (_url, init) => {
    if (init.method === "GET") {
      getCount += 1;
      return new Response(JSON.stringify({ sha: `sha-${getCount}` }), { status: 200 });
    }
    putCount += 1;
    if (putCount === 1) {
      return new Response(JSON.stringify({ message: "Conflict" }), { status: 409 });
    }
    const body = JSON.parse(init.body);
    assert.equal(body.sha, "sha-2");
    return new Response(JSON.stringify({ content: { sha: "sha-3" } }), { status: 200 });
  };

  const res = await upsertFile(
    "tok",
    {
      owner: "u",
      repo: "r",
      branch: "main",
      path: "a.py",
      content: "pass",
      message: "Update"
    },
    mockFetch
  );

  assert.equal(res.content.sha, "sha-3");
  assert.equal(getCount, 2);
  assert.equal(putCount, 2);
});

test("getFileSha returns null on 404", async () => {
  const sha = await getFileSha(
    "tok",
    "u",
    "r",
    "main",
    "missing.py",
    async () => new Response("{}", { status: 404 })
  );
  assert.equal(sha, null);
});

test("stats tracks daily solve status, streaks, difficulty, and bar series", () => {
  const day1 = new Date(2026, 11, 5, 10, 0).getTime();
  const day2 = new Date(2026, 11, 6, 14, 0).getTime();
  const day3 = new Date(2026, 11, 7, 9, 0).getTime();

  let stats = createEmptyStats();
  stats = recordSolveStats(stats, { titleSlug: "two-sum", difficulty: "Easy" }, day1);
  stats = recordSolveStats(stats, { titleSlug: "add-two-numbers", difficulty: "Medium" }, day2);
  stats = recordSolveStats(stats, { titleSlug: "add-two-numbers", difficulty: "Medium" }, day2 + 60000);
  stats = recordSolveStats(stats, { titleSlug: "median-of-two-sorted-arrays", difficulty: "Hard" }, day3);
  stats = recordSolveStats(stats, { titleSlug: "valid-parentheses", difficulty: "Easy" }, day3 + 5000);

  const summary = computeStatsSummary(stats, day3, 7);
  assert.equal(summary.todayKey, getLocalDateKey(day3));
  assert.equal(summary.solvedToday, true);
  assert.equal(summary.todayCount, 2);
  assert.equal(summary.currentStreak, 3);
  assert.equal(summary.longestStreak, 3);
  assert.equal(summary.totalUniqueSolved, 4);
  assert.equal(summary.totalSubmissions, 5);
  assert.deepEqual(summary.difficultyCounts, {
    Easy: 2,
    Medium: 1,
    Hard: 1,
    Unknown: 0
  });
  assert.equal(summary.dailySeries.length, 7);
  assert.equal(summary.dailySeries[6].count, 2);
  assert.equal(summary.dailySeries[6].isToday, true);
});

test("contest helpers detect active contests and partition queues accurately", async () => {
  assert.equal(
    extractContestSlugFromPath("/contest/weekly-contest-425/problems/two-sum/"),
    "weekly-contest-425"
  );
  assert.equal(extractContestSlugFromPath("/problems/two-sum/"), "");

  const schedule = await fetchContestSchedule("weekly-contest-425", async () =>
    new Response(
      JSON.stringify({
        contest: {
          title: "Weekly Contest 425",
          start_time: 1000,
          duration: 5400
        }
      }),
      { status: 200 }
    )
  );
  assert.deepEqual(schedule, {
    slug: "weekly-contest-425",
    title: "Weekly Contest 425",
    startTimeMs: 1000 * 1000,
    endTimeMs: 6400 * 1000
  });

  assert.equal(isContestActive(schedule, 6000 * 1000), true);
  assert.equal(isContestActive(schedule, 6400 * 1000), false);

  let queue = [];
  queue = upsertPendingContestItem(queue, {
    contestSlug: "weekly-contest-425",
    contestEndMs: 6400 * 1000,
    submission: { titleSlug: "q1", code: "v1" }
  });
  queue = upsertPendingContestItem(queue, {
    contestSlug: "weekly-contest-425",
    contestEndMs: 6400 * 1000,
    submission: { titleSlug: "q1", code: "v2" }
  });
  assert.equal(queue.length, 1);
  assert.equal(queue[0].submission.code, "v2");

  const { ready, waiting } = partitionPendingQueue(queue, 7000 * 1000);
  assert.equal(ready.length, 1);
  assert.equal(waiting.length, 0);
});

test("security helpers enforce sender origins and sanitize submission payloads", () => {
  const extId = "abcdefghijklmnop";
  const extBase = `chrome-extension://${extId}/`;

  assert.equal(isLeetCodeOriginUrl("https://leetcode.com/problems/two-sum/"), true);
  assert.equal(isLeetCodeOriginUrl("https://evil-leetcode.com/problems/two-sum/"), false);
  assert.equal(isLeetCodeOriginUrl("http://leetcode.com/problems/two-sum/"), false);

  assert.equal(
    isTrustedExtensionPageSender({ id: extId, url: `${extBase}src/popup.html` }, extId, extBase),
    true
  );
  assert.equal(
    isTrustedExtensionPageSender({ id: extId, tab: { id: 1 }, url: "https://leetcode.com/" }, extId, extBase),
    false
  );
  assert.equal(
    isTrustedExtensionPageSender({ id: "other-ext", url: `${extBase}src/popup.html` }, extId, extBase),
    false
  );

  assert.equal(
    isTrustedContentScriptSender({ id: extId, tab: { id: 1 }, url: "https://leetcode.com/problems/two-sum/" }, extId),
    true
  );
  assert.equal(
    isTrustedContentScriptSender({ id: extId, tab: { id: 1 }, url: "https://example.com/" }, extId),
    false
  );

  assert.equal(validateAndNormalizeSubmissionPayload(null), null);
  assert.equal(validateAndNormalizeSubmissionPayload({ slug: "../evil" }), null);

  const normalized = validateAndNormalizeSubmissionPayload({
    submissionId: "12345abc",
    accepted: 1,
    slug: "two-sum",
    contestSlug: "weekly-contest-425",
    difficulty: "Easy",
    code: "print(1)"
  });
  assert.equal(normalized.submissionId, "12345");
  assert.equal(normalized.accepted, true);
  assert.equal(normalized.contestSlug, "weekly-contest-425");
});
