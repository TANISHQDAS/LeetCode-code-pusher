export function getLocalDateKey(input = Date.now()) {
  const date = input instanceof Date ? input : new Date(input);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function addDaysToDateKey(dateKey, deltaDays) {
  const [y, m, d] = dateKey.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + deltaDays);
  return getLocalDateKey(date);
}

export function createEmptyStats() {
  return {
    dailySolves: {},
    solvedProblems: {},
    totalSubmissions: 0
  };
}

export function recordSolveStats(existingStats, submission, nowMs = Date.now()) {
  const base = existingStats && typeof existingStats === "object"
    ? existingStats
    : createEmptyStats();

  const dailySolves = { ...(base.dailySolves || {}) };
  const solvedProblems = { ...(base.solvedProblems || {}) };
  const dateKey = getLocalDateKey(nowMs);
  const problemKey = String(
    submission.titleSlug || submission.slug || submission.questionId || submission.submissionId || "unknown"
  );

  const dayList = Array.isArray(dailySolves[dateKey]) ? [...dailySolves[dateKey]] : [];
  if (!dayList.includes(problemKey)) {
    dayList.push(problemKey);
  }
  dailySolves[dateKey] = dayList;

  const prevProblem = solvedProblems[problemKey] || {};
  solvedProblems[problemKey] = {
    title: submission.title || prevProblem.title || problemKey,
    questionFrontendId: submission.questionFrontendId || prevProblem.questionFrontendId || "",
    difficulty: submission.difficulty || prevProblem.difficulty || "Unknown",
    firstSolvedAt: prevProblem.firstSolvedAt || nowMs,
    lastSolvedAt: nowMs
  };

  return {
    dailySolves,
    solvedProblems,
    totalSubmissions: (typeof base.totalSubmissions === "number" ? base.totalSubmissions : 0) + 1
  };
}

function computeStreaks(dailySolves, todayKey) {
  const activeDates = Object.keys(dailySolves)
    .filter((k) => Array.isArray(dailySolves[k]) && dailySolves[k].length > 0)
    .sort();

  if (activeDates.length === 0) {
    return { currentStreak: 0, longestStreak: 0 };
  }

  let longestStreak = 0;
  let running = 0;
  let prevKey = null;

  for (const key of activeDates) {
    if (prevKey && addDaysToDateKey(prevKey, 1) === key) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > longestStreak) {
      longestStreak = running;
    }
    prevKey = key;
  }

  // Current streak counts back from today (or yesterday if not yet solved today)
  let currentStreak = 0;
  let cursor = Array.isArray(dailySolves[todayKey]) && dailySolves[todayKey].length > 0
    ? todayKey
    : addDaysToDateKey(todayKey, -1);

  while (Array.isArray(dailySolves[cursor]) && dailySolves[cursor].length > 0) {
    currentStreak += 1;
    cursor = addDaysToDateKey(cursor, -1);
  }

  return { currentStreak, longestStreak };
}

export function computeStatsSummary(rawStats, nowMs = Date.now(), daysCount = 7) {
  const stats = rawStats && typeof rawStats === "object" ? rawStats : createEmptyStats();
  const dailySolves = stats.dailySolves || {};
  const solvedProblems = stats.solvedProblems || {};

  const todayKey = getLocalDateKey(nowMs);
  const todayList = Array.isArray(dailySolves[todayKey]) ? dailySolves[todayKey] : [];
  const todayCount = todayList.length;
  const solvedToday = todayCount > 0;

  const { currentStreak, longestStreak } = computeStreaks(dailySolves, todayKey);

  const difficultyCounts = {
    Easy: 0,
    Medium: 0,
    Hard: 0,
    Unknown: 0
  };

  const problemValues = Object.values(solvedProblems);
  for (const p of problemValues) {
    const diff = p?.difficulty;
    if (diff === "Easy" || diff === "Medium" || diff === "Hard") {
      difficultyCounts[diff] += 1;
    } else {
      difficultyCounts.Unknown += 1;
    }
  }

  const weekdayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const dailySeries = [];
  for (let offset = daysCount - 1; offset >= 0; offset -= 1) {
    const dateKey = addDaysToDateKey(todayKey, -offset);
    const [y, m, d] = dateKey.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    const count = Array.isArray(dailySolves[dateKey]) ? dailySolves[dateKey].length : 0;
    dailySeries.push({
      dateKey,
      weekday: weekdayNames[dt.getDay()],
      shortDate: `${m}/${d}`,
      count,
      isToday: dateKey === todayKey
    });
  }

  return {
    todayKey,
    solvedToday,
    todayCount,
    currentStreak,
    longestStreak,
    totalUniqueSolved: problemValues.length,
    totalSubmissions: stats.totalSubmissions || 0,
    difficultyCounts,
    dailySeries
  };
}
