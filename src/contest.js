const DEFAULT_CONTEST_HOLD_MS = 95 * 60 * 1000;
const CONTEST_SLUG_RE = /^[a-z0-9-]+$/i;

export function sanitizeContestSlug(slug) {
  if (typeof slug !== "string") return "";
  const trimmed = slug.trim();
  return CONTEST_SLUG_RE.test(trimmed) ? trimmed : "";
}

export function extractContestSlugFromPath(pathname) {
  if (!pathname || typeof pathname !== "string") return "";
  const match = pathname.match(/^\/contest\/([^/?#]+)\/problems\//);
  return match ? sanitizeContestSlug(match[1]) : "";
}

export async function fetchContestSchedule(contestSlug, fetchImpl = fetch) {
  const safeSlug = sanitizeContestSlug(contestSlug);
  if (!safeSlug) return null;
  try {
    const res = await fetchImpl(
      `https://leetcode.com/contest/api/info/${encodeURIComponent(safeSlug)}/`,
      { credentials: "include" }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const contest = data?.contest;
    if (!contest || typeof contest.start_time !== "number" || typeof contest.duration !== "number") {
      return null;
    }
    const startTimeMs = contest.start_time * 1000;
    const endTimeMs = (contest.start_time + contest.duration) * 1000;
    return {
      slug: safeSlug,
      title: typeof contest.title === "string" && contest.title ? contest.title : safeSlug,
      startTimeMs,
      endTimeMs
    };
  } catch {
    return null;
  }
}

export function isContestActive(contestInfo, nowMs = Date.now()) {
  if (!contestInfo) return false;
  if (typeof contestInfo.endTimeMs === "number") {
    return nowMs < contestInfo.endTimeMs;
  }
  return false;
}

export function upsertPendingContestItem(queue, newItem) {
  const list = Array.isArray(queue) ? [...queue] : [];
  const contestSlug = newItem.contestSlug || "";
  const problemSlug = newItem.submission?.titleSlug || newItem.submission?.slug || "";

  const idx = list.findIndex(
    (item) =>
      item.contestSlug === contestSlug &&
      (item.submission?.titleSlug || item.submission?.slug || "") === problemSlug &&
      problemSlug !== ""
  );

  if (idx >= 0) {
    list[idx] = newItem;
  } else {
    list.push(newItem);
  }
  return list;
}

export function partitionPendingQueue(queue, nowMs = Date.now()) {
  const ready = [];
  const waiting = [];
  for (const item of Array.isArray(queue) ? queue : []) {
    if (typeof item.contestEndMs === "number" && nowMs >= item.contestEndMs) {
      ready.push(item);
    } else {
      waiting.push(item);
    }
  }
  return { ready, waiting };
}

export function resolveFallbackContestEndMs(nowMs = Date.now()) {
  return nowMs + DEFAULT_CONTEST_HOLD_MS;
}
