import {
  buildCommitMessage,
  buildReadmeMarkdown,
  buildSubmissionPaths,
  isSafeGitHubUrl,
  isValidGitBranch,
  isValidGitHubOwnerOrRepo,
  sanitizeBasePath
} from "./shared.js";
import {
  createRepo,
  getFileSha,
  getRepoInfo,
  listUserRepos,
  upsertFile,
  verifyToken
} from "./github.js";
import {
  fetchContestSchedule,
  isContestActive,
  partitionPendingQueue,
  resolveFallbackContestEndMs,
  upsertPendingContestItem
} from "./contest.js";
import { recordSolveStats } from "./stats.js";
import {
  isTrustedContentScriptSender,
  isTrustedExtensionPageSender,
  validateAndNormalizeSubmissionPayload
} from "./security.js";

const CONTEST_ALARM_NAME = "contest-upload-check";

const DEFAULT_SETTINGS = {
  owner: "",
  repo: "",
  branch: "main",
  basePath: "",
  folderStyle: "problem-folder",
  includeReadme: true,
  onlyAccepted: true,
  trackStats: true
};

let uploadQueue = Promise.resolve();

function enqueueTask(task) {
  const next = uploadQueue.then(task, task);
  uploadQueue = next.catch(() => {});
  return next;
}

/**
 * Reads settings and auth token separately so content scripts never touch token storage.
 * Migrates legacy `settings.token` into `githubAuth.token` if present.
 */
async function getConfig() {
  const stored = await chrome.storage.local.get(["settings", "githubAuth"]);
  const rawSettings = stored.settings || {};
  let token = typeof stored.githubAuth?.token === "string" ? stored.githubAuth.token : "";

  if (!token && typeof rawSettings.token === "string" && rawSettings.token) {
    token = rawSettings.token;
    const { token: _removed, ...cleanSettings } = rawSettings;
    await chrome.storage.local.set({
      githubAuth: { token },
      settings: { ...DEFAULT_SETTINGS, ...cleanSettings }
    });
  }

  const { token: _ignored, ...restSettings } = rawSettings;
  return {
    token,
    settings: { ...DEFAULT_SETTINGS, ...restSettings }
  };
}

async function recordUploadHistory(entry) {
  const stored = await chrome.storage.local.get(["recentUploads", "totalUploaded"]);
  const recent = Array.isArray(stored.recentUploads) ? stored.recentUploads : [];
  const nextRecent = [entry, ...recent].slice(0, 20);
  const nextTotal = (typeof stored.totalUploaded === "number" ? stored.totalUploaded : 0) + 1;
  await chrome.storage.local.set({
    recentUploads: nextRecent,
    totalUploaded: nextTotal
  });
}

async function recordLocalStats(submission, settings) {
  if (!submission?.accepted || settings.trackStats === false) return;
  const stored = await chrome.storage.local.get(["solveStats"]);
  const nextStats = recordSolveStats(stored.solveStats, submission, submission.timestamp || Date.now());
  await chrome.storage.local.set({ solveStats: nextStats });
}

async function uploadSubmissionNow(submission, token, settings) {
  if (!submission.code) {
    return {
      ok: false,
      skipped: false,
      reason: "Could not read submitted source code from LeetCode."
    };
  }

  const branch = settings.branch || "main";
  const { codePath, readmePath } = buildSubmissionPaths(submission, settings);
  const commitMessage = buildCommitMessage(submission);

  if (settings.includeReadme && readmePath) {
    const existingReadmeSha = await getFileSha(
      token,
      settings.owner,
      settings.repo,
      branch,
      readmePath
    );

    if (!existingReadmeSha) {
      const readmeContent = buildReadmeMarkdown(submission);
      await upsertFile(token, {
        owner: settings.owner,
        repo: settings.repo,
        branch,
        path: readmePath,
        content: readmeContent,
        message: `Add README for ${submission.questionFrontendId ? `${submission.questionFrontendId}. ` : ""}${submission.title || submission.slug}`
      });
    }
  }

  const result = await upsertFile(token, {
    owner: settings.owner,
    repo: settings.repo,
    branch,
    path: codePath,
    content: submission.code,
    message: commitMessage
  });

  const candidateUrl = result?.content?.html_url;
  const fallbackUrl = `https://github.com/${encodeURIComponent(settings.owner)}/${encodeURIComponent(settings.repo)}/blob/${encodeURIComponent(branch)}/${codePath}`;
  const htmlUrl = isSafeGitHubUrl(candidateUrl) ? candidateUrl : fallbackUrl;

  await recordUploadHistory({
    id: String(submission.submissionId || Date.now()),
    questionFrontendId: submission.questionFrontendId || "",
    title: submission.title || submission.slug || "LeetCode Problem",
    slug: submission.titleSlug || submission.slug || "",
    lang: submission.prettyLang || submission.lang || "",
    difficulty: submission.difficulty || "",
    statusMsg: submission.statusMsg || "Accepted",
    runtime: submission.runtime || "",
    memory: submission.memory || "",
    contestTitle: submission.contestInfo?.title || submission.contestSlug || "",
    path: codePath,
    url: htmlUrl,
    uploadedAt: Date.now()
  });

  return {
    ok: true,
    path: codePath,
    url: htmlUrl,
    repo: `${settings.owner}/${settings.repo}`
  };
}

async function scheduleNextContestAlarm(waitingItems) {
  if (!Array.isArray(waitingItems) || waitingItems.length === 0) {
    await chrome.alarms.clear(CONTEST_ALARM_NAME);
    return;
  }
  const earliestEndMs = Math.min(
    ...waitingItems.map((item) => item.contestEndMs || resolveFallbackContestEndMs())
  );
  const when = Math.max(Date.now() + 30_000, earliestEndMs + 15_000);
  await chrome.alarms.create(CONTEST_ALARM_NAME, { when });
}

async function queueContestSubmission(submission, contestInfo) {
  const contestSlug = submission.contestSlug || contestInfo?.slug || "contest";
  const contestTitle = contestInfo?.title || contestSlug;
  const contestEndMs =
    typeof contestInfo?.endTimeMs === "number"
      ? contestInfo.endTimeMs
      : resolveFallbackContestEndMs();

  const stored = await chrome.storage.local.get(["pendingContestUploads"]);
  const nextQueue = upsertPendingContestItem(stored.pendingContestUploads, {
    id: String(submission.submissionId || Date.now()),
    contestSlug,
    contestTitle,
    contestEndMs,
    queuedAt: Date.now(),
    attempts: 0,
    lastError: "",
    submission
  });

  await chrome.storage.local.set({ pendingContestUploads: nextQueue });
  await scheduleNextContestAlarm(nextQueue);

  return {
    ok: true,
    queued: true,
    contestSlug,
    contestTitle,
    contestEndMs
  };
}

async function processPendingContestUploads() {
  const { token, settings } = await getConfig();
  const stored = await chrome.storage.local.get(["pendingContestUploads"]);
  const queue = Array.isArray(stored.pendingContestUploads)
    ? stored.pendingContestUploads
    : [];

  if (queue.length === 0) {
    return { processed: 0, remaining: 0 };
  }

  const { ready, waiting } = partitionPendingQueue(queue, Date.now());
  if (ready.length === 0) {
    await scheduleNextContestAlarm(waiting);
    return { processed: 0, remaining: waiting.length };
  }

  if (!token || !settings.owner || !settings.repo) {
    await scheduleNextContestAlarm(queue);
    return { processed: 0, remaining: queue.length };
  }

  let processed = 0;
  const stillRemaining = [...waiting];

  for (const item of ready) {
    try {
      if (item.contestSlug) {
        const freshInfo = await fetchContestSchedule(item.contestSlug);
        if (freshInfo && isContestActive(freshInfo, Date.now())) {
          stillRemaining.push({
            ...item,
            contestTitle: freshInfo.title || item.contestTitle,
            contestEndMs: freshInfo.endTimeMs
          });
          continue;
        }
      }

      const res = await uploadSubmissionNow(item.submission, token, settings);
      if (res.ok) {
        processed += 1;
      } else {
        stillRemaining.push({
          ...item,
          attempts: (item.attempts || 0) + 1,
          lastError: res.reason || "Upload failed"
        });
      }
    } catch (err) {
      stillRemaining.push({
        ...item,
        attempts: (item.attempts || 0) + 1,
        lastError: err?.message || "Upload failed",
        contestEndMs: Date.now() + 5 * 60 * 1000
      });
    }
  }

  await chrome.storage.local.set({ pendingContestUploads: stillRemaining });
  await scheduleNextContestAlarm(stillRemaining);

  return { processed, remaining: stillRemaining.length };
}

async function handleSubmission(rawSubmission) {
  const submission = validateAndNormalizeSubmissionPayload(rawSubmission);
  if (!submission) {
    return {
      ok: false,
      skipped: true,
      reason: "Ignored invalid submission payload."
    };
  }

  const { token, settings } = await getConfig();

  if (submission.accepted) {
    await recordLocalStats(submission, settings);
  }

  if (!token || !settings.owner || !settings.repo) {
    return {
      ok: false,
      skipped: true,
      reason: "GitHub is not configured yet. Open the extension popup to connect your repo."
    };
  }

  if (settings.onlyAccepted && !submission.accepted) {
    return {
      ok: false,
      skipped: true,
      reason: `Skipped non-accepted submission (${submission.statusMsg || "Not Accepted"}).`
    };
  }

  if (submission.contestSlug) {
    let contestInfo = submission.contestInfo || null;
    if (!contestInfo) {
      contestInfo = await fetchContestSchedule(submission.contestSlug);
    }

    if (!contestInfo || isContestActive(contestInfo, Date.now())) {
      return queueContestSubmission(submission, contestInfo);
    }
  }

  return uploadSubmissionNow(submission, token, settings);
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm?.name === CONTEST_ALARM_NAME) {
    enqueueTask(() => processPendingContestUploads());
  }
});

chrome.runtime.onStartup.addListener(() => {
  enqueueTask(() => processPendingContestUploads());
});

chrome.runtime.onInstalled.addListener(() => {
  enqueueTask(() => processPendingContestUploads());
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    const extBaseUrl = chrome.runtime.getURL("");
    const isExtPage = isTrustedExtensionPageSender(sender, chrome.runtime.id, extBaseUrl);
    const isContentTab = isTrustedContentScriptSender(sender, chrome.runtime.id);

    if (!isExtPage && !isContentTab) {
      sendResponse({ ok: false, reason: "Unauthorized message sender." });
      return;
    }

    switch (message?.type) {
      case "GET_SYNC_PREFS": {
        const { token, settings } = await getConfig();
        sendResponse({
          ok: true,
          configured: Boolean(token && settings.owner && settings.repo),
          repoFullName:
            settings.owner && settings.repo ? `${settings.owner}/${settings.repo}` : "",
          onlyAccepted: settings.onlyAccepted !== false
        });
        return;
      }

      case "UPLOAD_SUBMISSION": {
        const res = await enqueueTask(() => handleSubmission(message.payload));
        sendResponse(res);
        return;
      }

      // Privileged operations: strictly restricted to extension popup/pages
      case "GET_SETTINGS_FOR_UI": {
        if (!isExtPage) {
          sendResponse({ ok: false, reason: "Forbidden from content script." });
          return;
        }
        const { token, settings } = await getConfig();
        const stored = await chrome.storage.local.get([
          "recentUploads",
          "totalUploaded",
          "pendingContestUploads",
          "solveStats"
        ]);
        sendResponse({
          ok: true,
          hasToken: Boolean(token),
          tokenMasked: token ? `${token.slice(0, 4)}••••••••${token.slice(-4)}` : "",
          settings,
          recentUploads: stored.recentUploads || [],
          totalUploaded: stored.totalUploaded || 0,
          pendingContestUploads: stored.pendingContestUploads || [],
          solveStats: stored.solveStats || null
        });
        return;
      }

      case "SAVE_SETTINGS": {
        if (!isExtPage) {
          sendResponse({ ok: false, reason: "Forbidden from content script." });
          return;
        }
        const incoming = message.settings || {};
        const { token: existingToken } = await getConfig();
        const nextToken =
          typeof message.newToken === "string" && message.newToken.trim()
            ? message.newToken.trim()
            : existingToken;

        if (!nextToken) {
          sendResponse({ ok: false, reason: "GitHub token is required." });
          return;
        }
        if (!isValidGitHubOwnerOrRepo(incoming.owner) || !isValidGitHubOwnerOrRepo(incoming.repo)) {
          sendResponse({ ok: false, reason: "Invalid repository owner/name." });
          return;
        }
        const branch = String(incoming.branch || "main").trim() || "main";
        if (!isValidGitBranch(branch)) {
          sendResponse({ ok: false, reason: "Invalid branch name." });
          return;
        }

        await getRepoInfo(nextToken, incoming.owner, incoming.repo);

        const cleanSettings = {
          owner: incoming.owner.trim(),
          repo: incoming.repo.trim(),
          branch,
          basePath: sanitizeBasePath(incoming.basePath || "").join("/"),
          folderStyle: ["problem-folder", "difficulty-folder", "flat"].includes(incoming.folderStyle)
            ? incoming.folderStyle
            : "problem-folder",
          onlyAccepted: incoming.onlyAccepted !== false,
          includeReadme: incoming.includeReadme !== false,
          trackStats: incoming.trackStats !== false
        };

        await chrome.storage.local.set({
          githubAuth: { token: nextToken },
          settings: cleanSettings
        });

        sendResponse({ ok: true, settings: cleanSettings, hasToken: true });
        return;
      }

      case "VERIFY_TOKEN": {
        if (!isExtPage) {
          sendResponse({ ok: false, reason: "Forbidden from content script." });
          return;
        }
        const { token: existingToken } = await getConfig();
        const tokenToUse =
          typeof message.token === "string" && message.token.trim()
            ? message.token.trim()
            : existingToken;
        const user = await verifyToken(tokenToUse);
        const repos = await listUserRepos(tokenToUse);
        sendResponse({
          ok: true,
          user: {
            login: user.login,
            name: user.name
          },
          repos: repos.map((r) => ({
            fullName: r.full_name,
            owner: r.owner?.login,
            name: r.name,
            defaultBranch: r.default_branch,
            private: r.private
          }))
        });
        return;
      }

      case "CREATE_REPO": {
        if (!isExtPage) {
          sendResponse({ ok: false, reason: "Forbidden from content script." });
          return;
        }
        const { token: existingToken } = await getConfig();
        const tokenToUse =
          typeof message.token === "string" && message.token.trim()
            ? message.token.trim()
            : existingToken;
        const repo = await createRepo(tokenToUse, message.name, message.isPrivate);
        sendResponse({
          ok: true,
          repo: {
            fullName: repo.full_name,
            owner: repo.owner?.login,
            name: repo.name,
            defaultBranch: repo.default_branch || "main",
            private: repo.private
          }
        });
        return;
      }

      case "FLUSH_CONTEST_QUEUE": {
        if (!isExtPage) {
          sendResponse({ ok: false, reason: "Forbidden from content script." });
          return;
        }
        const res = await enqueueTask(() => processPendingContestUploads());
        sendResponse({ ok: true, ...res });
        return;
      }

      case "CLEAR_HISTORY": {
        if (!isExtPage) {
          sendResponse({ ok: false, reason: "Forbidden from content script." });
          return;
        }
        await chrome.storage.local.set({ recentUploads: [], totalUploaded: 0 });
        sendResponse({ ok: true });
        return;
      }

      case "DELETE_TOKEN": {
        if (!isExtPage) {
          sendResponse({ ok: false, reason: "Forbidden from content script." });
          return;
        }
        await chrome.storage.local.remove(["githubAuth"]);
        sendResponse({ ok: true });
        return;
      }

      case "DELETE_ALL_DATA": {
        if (!isExtPage) {
          sendResponse({ ok: false, reason: "Forbidden from content script." });
          return;
        }
        await chrome.alarms.clearAll();
        await chrome.storage.local.clear();
        sendResponse({ ok: true });
        return;
      }

      default:
        sendResponse({ ok: false, reason: "Unknown message type" });
    }
  })().catch((err) => {
    sendResponse({
      ok: false,
      reason: err?.message || "Unexpected extension error"
    });
  });

  return true;
});
