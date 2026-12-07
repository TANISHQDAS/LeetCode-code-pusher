(() => {
  if (window.__lcToGhInstalled) return;
  window.__lcToGhInstalled = true;

  const CONTEST_SUBMIT_RE = /\/contest\/([^/?#]+)\/problems\/([^/?#]+)\/submit\/?(?:[?#].*)?$/;
  const PROBLEM_SUBMIT_RE = /\/problems\/([^/?#]+)\/submit\/?(?:[?#].*)?$/;
  const CHECK_RE = /\/submissions(?:\/detail)?\/(\d+)\/check\/?(?:[?#].*)?$/;

  const pendingBySubmissionId = new Map();
  const emittedSubmissionIds = new Set();

  function getContextFromLocation() {
    const contestMatch = window.location.pathname.match(/^\/contest\/([^/?#]+)\/problems\/([^/?#]+)/);
    if (contestMatch) {
      return {
        contestSlug: contestMatch[1],
        slug: contestMatch[2]
      };
    }
    const probMatch = window.location.pathname.match(/^\/problems\/([^/?#]+)/);
    return {
      contestSlug: "",
      slug: probMatch ? probMatch[1] : ""
    };
  }

  function matchSubmitUrl(url) {
    const contestMatch = url.match(CONTEST_SUBMIT_RE);
    if (contestMatch) {
      return { contestSlug: contestMatch[1], slug: contestMatch[2] };
    }
    const probMatch = url.match(PROBLEM_SUBMIT_RE);
    if (probMatch) {
      const loc = getContextFromLocation();
      return { contestSlug: loc.contestSlug || "", slug: probMatch[1] };
    }
    return null;
  }

  function emitSubmission(payload) {
    window.postMessage(
      {
        source: "LC_TO_GH",
        type: "SUBMISSION_RESULT",
        payload
      },
      window.location.origin
    );
  }

  function handleCheckResponse(submissionId, data) {
    if (!data || data.state !== "SUCCESS") return;
    const idKey = String(submissionId);
    if (emittedSubmissionIds.has(idKey)) return;
    emittedSubmissionIds.add(idKey);

    const pending = pendingBySubmissionId.get(idKey) || {};
    pendingBySubmissionId.delete(idKey);

    const loc = getContextFromLocation();
    const accepted = data.status_msg === "Accepted" || data.status_code === 10;

    emitSubmission({
      submissionId: idKey,
      accepted,
      statusCode: data.status_code,
      statusMsg: data.status_msg || (accepted ? "Accepted" : "Failed"),
      contestSlug: pending.contestSlug || loc.contestSlug || "",
      slug: pending.slug || data.question_slug || loc.slug || "",
      questionId: pending.questionId || data.question_id || "",
      lang: pending.lang || data.lang || "",
      prettyLang: data.pretty_lang || "",
      code: pending.code || data.code || "",
      runtime: data.status_runtime || "",
      runtimePercentile:
        typeof data.runtime_percentile === "number" ? data.runtime_percentile : null,
      memory: data.status_memory || "",
      memoryPercentile:
        typeof data.memory_percentile === "number" ? data.memory_percentile : null,
      totalCorrect: data.total_correct ?? null,
      totalTestcases: data.total_testcases ?? null,
      timestamp: Date.now()
    });
  }

  async function extractRequestBodyText(input, init) {
    if (typeof init?.body === "string") {
      return init.body;
    }
    if (init?.body instanceof URLSearchParams) {
      return init.body.toString();
    }
    if (input instanceof Request) {
      try {
        return await input.clone().text();
      } catch {
        return "";
      }
    }
    return "";
  }

  const originalFetch = window.fetch;
  window.fetch = async function patchedFetch(input, init) {
    const url = typeof input === "string" ? input : input?.url || "";
    const method = (
      init?.method ||
      (input instanceof Request ? input.method : "GET")
    ).toUpperCase();

    const submitInfo = method === "POST" ? matchSubmitUrl(url) : null;
    let submitMeta = null;

    if (submitInfo) {
      try {
        const bodyText = await extractRequestBodyText(input, init);
        if (bodyText) {
          const parsed = JSON.parse(bodyText);
          submitMeta = {
            contestSlug: submitInfo.contestSlug,
            slug: submitInfo.slug,
            lang: parsed.lang || "",
            questionId: parsed.question_id || "",
            code: parsed.typed_code || ""
          };
        }
      } catch {
        // Ignore malformed request body; GraphQL fallback will still work.
      }
    }

    const response = await originalFetch.apply(this, arguments);

    if (submitInfo && response.ok) {
      try {
        const data = await response.clone().json();
        if (data?.submission_id) {
          pendingBySubmissionId.set(String(data.submission_id), {
            contestSlug: submitInfo.contestSlug,
            slug: submitInfo.slug,
            lang: submitMeta?.lang || "",
            questionId: submitMeta?.questionId || "",
            code: submitMeta?.code || ""
          });
        }
      } catch {
        // Ignore non-JSON responses.
      }
      return response;
    }

    const checkMatch = method === "GET" ? url.match(CHECK_RE) : null;
    if (checkMatch && response.ok) {
      try {
        const data = await response.clone().json();
        handleCheckResponse(checkMatch[1], data);
      } catch {
        // Ignore non-JSON responses.
      }
    }

    return response;
  };

  // Fallback hook for XMLHttpRequest if used on older pages
  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function patchedOpen(method, url) {
    this.__lcMethod = String(method || "GET").toUpperCase();
    this.__lcUrl = String(url || "");
    return origOpen.apply(this, arguments);
  };

  XMLHttpRequest.prototype.send = function patchedSend(body) {
    const method = this.__lcMethod;
    const url = this.__lcUrl || "";
    const submitInfo = method === "POST" ? matchSubmitUrl(url) : null;
    const checkMatch = method === "GET" ? url.match(CHECK_RE) : null;

    if (submitInfo || checkMatch) {
      let parsedBody = null;
      if (submitInfo && typeof body === "string") {
        try {
          parsedBody = JSON.parse(body);
        } catch {
          parsedBody = null;
        }
      }

      this.addEventListener("load", () => {
        if (this.status < 200 || this.status >= 300) return;
        try {
          const data = JSON.parse(this.responseText);
          if (submitInfo && data?.submission_id) {
            pendingBySubmissionId.set(String(data.submission_id), {
              contestSlug: submitInfo.contestSlug,
              slug: submitInfo.slug,
              lang: parsedBody?.lang || "",
              questionId: parsedBody?.question_id || "",
              code: parsedBody?.typed_code || ""
            });
          } else if (checkMatch) {
            handleCheckResponse(checkMatch[1], data);
          }
        } catch {
          // Ignore non-JSON responses.
        }
      });
    }

    return origSend.apply(this, arguments);
  };
})();
