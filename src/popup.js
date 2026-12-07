import { computeStatsSummary } from "./stats.js";
import { isSafeGitHubUrl } from "./shared.js";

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

const els = {
  connectionSummary: document.getElementById("connectionSummary"),
  statusDot: document.getElementById("statusDot"),
  tabs: document.querySelectorAll(".tab"),
  panels: document.querySelectorAll(".panel"),
  activityCount: document.getElementById("activityCount"),
  // Stats
  dailyStatusCard: document.getElementById("dailyStatusCard"),
  dailyStatusBadge: document.getElementById("dailyStatusBadge"),
  dailyStatusSub: document.getElementById("dailyStatusSub"),
  currentStreakVal: document.getElementById("currentStreakVal"),
  totalSolvedVal: document.getElementById("totalSolvedVal"),
  longestStreakVal: document.getElementById("longestStreakVal"),
  totalSubsVal: document.getElementById("totalSubsVal"),
  diffSummaryText: document.getElementById("diffSummaryText"),
  diffEasyBar: document.getElementById("diffEasyBar"),
  diffMedBar: document.getElementById("diffMedBar"),
  diffHardBar: document.getElementById("diffHardBar"),
  easyCountVal: document.getElementById("easyCountVal"),
  mediumCountVal: document.getElementById("mediumCountVal"),
  hardCountVal: document.getElementById("hardCountVal"),
  range7Btn: document.getElementById("range7Btn"),
  range14Btn: document.getElementById("range14Btn"),
  barChartContainer: document.getElementById("barChartContainer"),
  // Activity & Contest Queue
  pendingContestSection: document.getElementById("pendingContestSection"),
  pendingContestList: document.getElementById("pendingContestList"),
  flushQueueBtn: document.getElementById("flushQueueBtn"),
  totalSyncedText: document.getElementById("totalSyncedText"),
  activityList: document.getElementById("activityList"),
  clearActivityBtn: document.getElementById("clearActivityBtn"),
  // Settings & Privacy
  savedTokenHint: document.getElementById("savedTokenHint"),
  tokenInput: document.getElementById("tokenInput"),
  toggleTokenBtn: document.getElementById("toggleTokenBtn"),
  verifyTokenBtn: document.getElementById("verifyTokenBtn"),
  repoSelect: document.getElementById("repoSelect"),
  repoManualInput: document.getElementById("repoManualInput"),
  toggleNewRepoBtn: document.getElementById("toggleNewRepoBtn"),
  newRepoBox: document.getElementById("newRepoBox"),
  newRepoNameInput: document.getElementById("newRepoNameInput"),
  newRepoPrivateInput: document.getElementById("newRepoPrivateInput"),
  createRepoBtn: document.getElementById("createRepoBtn"),
  cancelNewRepoBtn: document.getElementById("cancelNewRepoBtn"),
  branchInput: document.getElementById("branchInput"),
  basePathInput: document.getElementById("basePathInput"),
  folderStyleSelect: document.getElementById("folderStyleSelect"),
  onlyAcceptedInput: document.getElementById("onlyAcceptedInput"),
  includeReadmeInput: document.getElementById("includeReadmeInput"),
  trackStatsInput: document.getElementById("trackStatsInput"),
  saveBtn: document.getElementById("saveBtn"),
  statusBanner: document.getElementById("statusBanner"),
  deleteTokenBtn: document.getElementById("deleteTokenBtn"),
  requestDeleteAllBtn: document.getElementById("requestDeleteAllBtn"),
  confirmDeleteBox: document.getElementById("confirmDeleteBox"),
  confirmDeleteAllBtn: document.getElementById("confirmDeleteAllBtn"),
  cancelDeleteAllBtn: document.getElementById("cancelDeleteAllBtn")
};

let cachedRepos = [];
let cachedSolveStats = null;
let hasSavedToken = false;
let chartDays = 7;

function switchTab(tabName) {
  els.tabs.forEach((t) => t.classList.toggle("active", t.dataset.tab === tabName));
  els.panels.forEach((p) => p.classList.toggle("active", p.id === `tab-${tabName}`));
}

function showBanner(type, text) {
  els.statusBanner.className = `banner ${type}`;
  els.statusBanner.textContent = text;
}

function hideBanner() {
  els.statusBanner.className = "banner hidden";
  els.statusBanner.textContent = "";
}

function parseOwnerRepo(value) {
  const cleaned = String(value || "")
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/\.git$/i, "");
  const parts = cleaned.split("/").filter(Boolean);
  if (parts.length < 2) return null;
  return { owner: parts[0], repo: parts[1] };
}

function updateHeaderStatus(hasToken, settings) {
  if (hasToken && settings.owner && settings.repo) {
    els.connectionSummary.textContent = `${settings.owner}/${settings.repo} (${settings.branch || "main"})`;
    els.statusDot.className = "dot connected";
  } else {
    els.connectionSummary.textContent = "Not connected";
    els.statusDot.className = "dot disconnected";
  }
}

function updateTokenHint(hasToken, masked) {
  hasSavedToken = Boolean(hasToken);
  if (hasToken) {
    els.savedTokenHint.textContent = `Token saved (${masked || "••••••••"}) — enter a new one only to replace it`;
    els.savedTokenHint.classList.remove("hidden");
    els.tokenInput.placeholder = "Token saved locally (leave blank to keep)";
  } else {
    els.savedTokenHint.textContent = "";
    els.savedTokenHint.classList.add("hidden");
    els.tokenInput.placeholder = "ghp_... or github_pat_...";
  }
}

function populateRepoSelect(repos, selectedFullName = "") {
  cachedRepos = repos;
  const defaultOpt = document.createElement("option");
  defaultOpt.value = "";
  defaultOpt.textContent = "Select a repository...";
  els.repoSelect.replaceChildren(defaultOpt);

  for (const r of repos) {
    const opt = document.createElement("option");
    opt.value = r.fullName;
    opt.textContent = `${r.fullName}${r.private ? " (private)" : ""}`;
    if (r.fullName.toLowerCase() === selectedFullName.toLowerCase()) {
      opt.selected = true;
    }
    els.repoSelect.appendChild(opt);
  }
  els.repoSelect.classList.remove("hidden");
}

function formatTimeAgo(ts) {
  if (!ts) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(ts).toLocaleDateString();
}

function renderBarChart(series) {
  const svgNS = "http://www.w3.org/2000/svg";
  const width = 344;
  const height = 132;
  const padTop = 20;
  const padBottom = 24;
  const padX = 8;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;
  const maxCount = Math.max(1, ...series.map((d) => d.count));

  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("class", "chart-svg");

  for (const ratio of [0, 0.5, 1]) {
    const y = padTop + plotH * (1 - ratio);
    const line = document.createElementNS(svgNS, "line");
    line.setAttribute("x1", String(padX));
    line.setAttribute("x2", String(width - padX));
    line.setAttribute("y1", String(y));
    line.setAttribute("y2", String(y));
    line.setAttribute("stroke", ratio === 0 ? "#30363d" : "#21262d");
    line.setAttribute("stroke-width", "1");
    svg.appendChild(line);
  }

  const step = plotW / series.length;
  const barW = Math.min(24, Math.max(10, step * 0.56));

  series.forEach((item, idx) => {
    const cx = padX + step * idx + step / 2;
    const x = cx - barW / 2;
    const barH = item.count > 0 ? Math.max(5, (item.count / maxCount) * plotH) : 2;
    const y = padTop + plotH - barH;

    const g = document.createElementNS(svgNS, "g");
    const title = document.createElementNS(svgNS, "title");
    title.textContent = `${item.dateKey}: ${item.count} question${item.count === 1 ? "" : "s"} solved`;
    g.appendChild(title);

    const rect = document.createElementNS(svgNS, "rect");
    rect.setAttribute("x", String(x));
    rect.setAttribute("y", String(y));
    rect.setAttribute("width", String(barW));
    rect.setAttribute("height", String(barH));
    rect.setAttribute("rx", "3");
    if (item.count === 0) {
      rect.setAttribute("fill", "#21262d");
    } else if (item.isToday) {
      rect.setAttribute("fill", "#3fb950");
    } else {
      rect.setAttribute("fill", "#2ea043");
    }
    g.appendChild(rect);

    if (item.count > 0) {
      const valText = document.createElementNS(svgNS, "text");
      valText.setAttribute("x", String(cx));
      valText.setAttribute("y", String(y - 5));
      valText.setAttribute("text-anchor", "middle");
      valText.setAttribute("fill", item.isToday ? "#3fb950" : "#c9d1d9");
      valText.setAttribute("font-size", "10");
      valText.setAttribute("font-weight", "600");
      valText.textContent = String(item.count);
      g.appendChild(valText);
    }

    const labelText = document.createElementNS(svgNS, "text");
    labelText.setAttribute("x", String(cx));
    labelText.setAttribute("y", String(height - 6));
    labelText.setAttribute("text-anchor", "middle");
    labelText.setAttribute("fill", item.isToday ? "#f0f6fc" : "#8b949e");
    labelText.setAttribute("font-size", series.length > 7 ? "8.5" : "10");
    labelText.setAttribute("font-weight", item.isToday ? "700" : "400");
    labelText.textContent = series.length > 7 ? item.shortDate : item.weekday;
    g.appendChild(labelText);

    svg.appendChild(g);
  });

  els.barChartContainer.replaceChildren(svg);
}

function renderStats(rawStats) {
  cachedSolveStats = rawStats;
  const summary = computeStatsSummary(rawStats, Date.now(), chartDays);

  if (summary.solvedToday) {
    els.dailyStatusCard.className = "daily-card solved";
    els.dailyStatusBadge.textContent = "Solved Today ✓";
    els.dailyStatusSub.textContent = `${summary.todayCount} problem${summary.todayCount === 1 ? "" : "s"} solved today`;
  } else {
    els.dailyStatusCard.className = "daily-card not-solved";
    els.dailyStatusBadge.textContent = "Not Solved Today";
    els.dailyStatusSub.textContent =
      summary.currentStreak > 0
        ? `Solve 1 problem today to extend your ${summary.currentStreak}-day streak`
        : "Solve 1 problem today to start your streak";
  }

  els.currentStreakVal.textContent = String(summary.currentStreak);
  els.totalSolvedVal.textContent = String(summary.totalUniqueSolved);
  els.longestStreakVal.textContent = String(summary.longestStreak);
  els.totalSubsVal.textContent = String(summary.totalSubmissions);

  const { Easy, Medium, Hard } = summary.difficultyCounts;
  const knownTotal = Easy + Medium + Hard;
  els.easyCountVal.textContent = String(Easy);
  els.mediumCountVal.textContent = String(Medium);
  els.hardCountVal.textContent = String(Hard);
  els.diffSummaryText.textContent = `${summary.totalUniqueSolved} total`;

  if (knownTotal > 0) {
    els.diffEasyBar.style.width = `${(Easy / knownTotal) * 100}%`;
    els.diffMedBar.style.width = `${(Medium / knownTotal) * 100}%`;
    els.diffHardBar.style.width = `${(Hard / knownTotal) * 100}%`;
  } else {
    els.diffEasyBar.style.width = "0%";
    els.diffMedBar.style.width = "0%";
    els.diffHardBar.style.width = "0%";
  }

  renderBarChart(summary.dailySeries);
}

function renderPendingQueue(pendingQueue = []) {
  if (!pendingQueue.length) {
    els.pendingContestSection.classList.add("hidden");
    els.pendingContestList.replaceChildren();
    return;
  }

  els.pendingContestSection.classList.remove("hidden");
  const fragment = document.createDocumentFragment();

  for (const item of pendingQueue) {
    const sub = item.submission || {};
    const card = document.createElement("div");
    card.className = "activity-item queued";

    const top = document.createElement("div");
    top.className = "activity-top";

    const title = document.createElement("span");
    title.className = "activity-title";
    title.textContent = `${sub.questionFrontendId ? `${sub.questionFrontendId}. ` : ""}${sub.title || sub.slug || "Contest Problem"}`;

    const badge = document.createElement("span");
    badge.className = "activity-lang queued";
    badge.textContent = "Queued";

    top.append(title, badge);

    const meta = document.createElement("div");
    meta.className = "activity-meta";
    const endTimeStr = item.contestEndMs
      ? new Date(item.contestEndMs).toLocaleString([], {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit"
        })
      : "contest end";
    meta.textContent = `${item.contestTitle || item.contestSlug} • Uploads after ${endTimeStr}`;

    card.append(top, meta);
    fragment.appendChild(card);
  }

  els.pendingContestList.replaceChildren(fragment);
}

function renderActivity(recentUploads = [], totalUploaded = 0, pendingQueue = []) {
  renderPendingQueue(pendingQueue);
  els.activityCount.textContent = String(recentUploads.length + pendingQueue.length);
  els.totalSyncedText.textContent = `${totalUploaded} solution${totalUploaded === 1 ? "" : "s"} synced`;

  if (!recentUploads.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent =
      "No submissions uploaded yet. Solve a problem on LeetCode and click Submit to sync automatically.";
    els.activityList.replaceChildren(empty);
    return;
  }

  const fragment = document.createDocumentFragment();

  for (const item of recentUploads) {
    const card = document.createElement("div");
    card.className = "activity-item";

    const top = document.createElement("div");
    top.className = "activity-top";

    const titleText = `${item.questionFrontendId ? `${item.questionFrontendId}. ` : ""}${item.title}`;
    let titleNode;
    if (isSafeGitHubUrl(item.url)) {
      const link = document.createElement("a");
      link.className = "activity-title";
      link.href = item.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = titleText;
      titleNode = link;
    } else {
      const span = document.createElement("span");
      span.className = "activity-title";
      span.textContent = titleText;
      titleNode = span;
    }

    const langPill = document.createElement("span");
    langPill.className = "activity-lang";
    langPill.textContent = item.lang || "Code";

    top.append(titleNode, langPill);

    const meta = document.createElement("div");
    meta.className = "activity-meta";
    const stats = [item.runtime, item.memory].filter(Boolean).join(" · ");
    const contestTag = item.contestTitle ? ` • ${item.contestTitle}` : "";
    meta.textContent = `${item.path}${stats ? ` • ${stats}` : ""}${contestTag} • ${formatTimeAgo(item.uploadedAt)}`;

    card.append(top, meta);
    fragment.appendChild(card);
  }

  els.activityList.replaceChildren(fragment);
}

async function loadState(preserveTab = false) {
  const res = await chrome.runtime.sendMessage({ type: "GET_SETTINGS_FOR_UI" });
  if (!res?.ok) return;

  const settings = { ...DEFAULT_SETTINGS, ...(res.settings || {}) };

  els.tokenInput.value = "";
  updateTokenHint(res.hasToken, res.tokenMasked);
  els.repoManualInput.value =
    settings.owner && settings.repo ? `${settings.owner}/${settings.repo}` : "";
  els.branchInput.value = settings.branch || "main";
  els.basePathInput.value = settings.basePath || "";
  els.folderStyleSelect.value = settings.folderStyle || "problem-folder";
  els.onlyAcceptedInput.checked = settings.onlyAccepted !== false;
  els.includeReadmeInput.checked = settings.includeReadme !== false;
  els.trackStatsInput.checked = settings.trackStats !== false;

  updateHeaderStatus(res.hasToken, settings);
  renderStats(res.solveStats);
  renderActivity(
    res.recentUploads || [],
    res.totalUploaded || 0,
    res.pendingContestUploads || []
  );

  if (!preserveTab) {
    if (res.hasToken && settings.owner && settings.repo) {
      switchTab("stats");
    } else {
      switchTab("settings");
    }
  }
}

els.tabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    switchTab(tab.dataset.tab);
  });
});

[els.range7Btn, els.range14Btn].forEach((btn) => {
  btn.addEventListener("click", () => {
    chartDays = Number(btn.dataset.days) || 7;
    els.range7Btn.classList.toggle("active", chartDays === 7);
    els.range14Btn.classList.toggle("active", chartDays === 14);
    renderStats(cachedSolveStats);
  });
});

els.flushQueueBtn.addEventListener("click", async () => {
  els.flushQueueBtn.disabled = true;
  try {
    await chrome.runtime.sendMessage({ type: "FLUSH_CONTEST_QUEUE" });
    await loadState(true);
  } finally {
    els.flushQueueBtn.disabled = false;
  }
});

els.toggleTokenBtn.addEventListener("click", () => {
  const isPassword = els.tokenInput.type === "password";
  els.tokenInput.type = isPassword ? "text" : "password";
  els.toggleTokenBtn.textContent = isPassword ? "Hide" : "Show";
});

els.verifyTokenBtn.addEventListener("click", async () => {
  const token = els.tokenInput.value.trim();
  if (!token && !hasSavedToken) {
    showBanner("error", "Please enter a GitHub Personal Access Token first.");
    return;
  }

  els.verifyTokenBtn.disabled = true;
  showBanner("info", "Verifying token and loading repositories...");

  try {
    const res = await chrome.runtime.sendMessage({ type: "VERIFY_TOKEN", token });
    if (!res?.ok) {
      showBanner("error", res?.reason || "Failed to verify GitHub token.");
      return;
    }

    populateRepoSelect(res.repos || [], els.repoManualInput.value.trim());
    showBanner(
      "success",
      `Connected as @${res.user.login}. Loaded ${res.repos.length} repositories.`
    );
  } catch (err) {
    showBanner("error", err?.message || "Failed to verify token.");
  } finally {
    els.verifyTokenBtn.disabled = false;
  }
});

els.repoSelect.addEventListener("change", () => {
  const fullName = els.repoSelect.value;
  if (!fullName) return;
  els.repoManualInput.value = fullName;
  const match = cachedRepos.find((r) => r.fullName === fullName);
  if (match?.defaultBranch) {
    els.branchInput.value = match.defaultBranch;
  }
});

els.toggleNewRepoBtn.addEventListener("click", () => {
  els.newRepoBox.classList.toggle("hidden");
});

els.cancelNewRepoBtn.addEventListener("click", () => {
  els.newRepoBox.classList.add("hidden");
});

els.createRepoBtn.addEventListener("click", async () => {
  const token = els.tokenInput.value.trim();
  const name = els.newRepoNameInput.value.trim();
  const isPrivate = els.newRepoPrivateInput.checked;

  if (!token && !hasSavedToken) {
    showBanner("error", "Enter your GitHub token before creating a repository.");
    return;
  }
  if (!name) {
    showBanner("error", "Enter a name for the new repository.");
    return;
  }

  els.createRepoBtn.disabled = true;
  showBanner("info", `Creating repository "${name}"...`);

  try {
    const res = await chrome.runtime.sendMessage({
      type: "CREATE_REPO",
      token,
      name,
      isPrivate
    });

    if (!res?.ok) {
      showBanner("error", res?.reason || "Could not create repository.");
      return;
    }

    const created = res.repo;
    populateRepoSelect([created, ...cachedRepos], created.fullName);
    els.repoManualInput.value = created.fullName;
    els.branchInput.value = created.defaultBranch || "main";
    els.newRepoNameInput.value = "";
    els.newRepoBox.classList.add("hidden");
    showBanner("success", `Created repository ${created.fullName}. Click Save Settings to apply.`);
  } catch (err) {
    showBanner("error", err?.message || "Could not create repository.");
  } finally {
    els.createRepoBtn.disabled = false;
  }
});

els.saveBtn.addEventListener("click", async () => {
  hideBanner();
  const newToken = els.tokenInput.value.trim();
  const parsed = parseOwnerRepo(els.repoManualInput.value);
  const branch = els.branchInput.value.trim() || "main";
  const basePath = els.basePathInput.value.trim();
  const folderStyle = els.folderStyleSelect.value;
  const onlyAccepted = els.onlyAcceptedInput.checked;
  const includeReadme = els.includeReadmeInput.checked;
  const trackStats = els.trackStatsInput.checked;

  if (!newToken && !hasSavedToken) {
    showBanner("error", "GitHub token is required.");
    return;
  }
  if (!parsed) {
    showBanner("error", "Enter a valid repository in owner/repo format.");
    return;
  }

  els.saveBtn.disabled = true;
  showBanner("info", `Checking access to ${parsed.owner}/${parsed.repo}...`);

  try {
    const res = await chrome.runtime.sendMessage({
      type: "SAVE_SETTINGS",
      newToken,
      settings: {
        owner: parsed.owner,
        repo: parsed.repo,
        branch,
        basePath,
        folderStyle,
        onlyAccepted,
        includeReadme,
        trackStats
      }
    });

    if (!res?.ok) {
      showBanner("error", res?.reason || "Could not save settings.");
      return;
    }

    await loadState(true);
    showBanner("success", "Settings saved! Accepted LeetCode submissions will now auto-sync.");
  } catch (err) {
    showBanner("error", err?.message || "Failed to save settings.");
  } finally {
    els.saveBtn.disabled = false;
  }
});

els.clearActivityBtn.addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "CLEAR_HISTORY" });
  await loadState(true);
});

els.deleteTokenBtn.addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "DELETE_TOKEN" });
  await loadState(true);
  showBanner("info", "GitHub token removed from local storage.");
});

els.requestDeleteAllBtn.addEventListener("click", () => {
  els.confirmDeleteBox.classList.remove("hidden");
});

els.cancelDeleteAllBtn.addEventListener("click", () => {
  els.confirmDeleteBox.classList.add("hidden");
});

els.confirmDeleteAllBtn.addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "DELETE_ALL_DATA" });
  els.confirmDeleteBox.classList.add("hidden");
  els.repoSelect.classList.add("hidden");
  await loadState(true);
  showBanner("info", "All local extension data, tokens, stats, and queued uploads have been erased.");
});

loadState(false);
