import {
  encodeBase64Utf8,
  isValidGitBranch,
  isValidGitHubOwnerOrRepo
} from "./shared.js";

const GITHUB_API_BASE = "https://api.github.com";

function encodeGitHubPath(path) {
  const segments = String(path || "")
    .split("/")
    .filter((seg) => seg && seg !== "." && seg !== "..");
  if (segments.length === 0) {
    throw new Error("Invalid repository file path.");
  }
  return segments.map((segment) => encodeURIComponent(segment)).join("/");
}

function assertRepoCoordinates(owner, repo, branch = "main") {
  if (!isValidGitHubOwnerOrRepo(owner) || !isValidGitHubOwnerOrRepo(repo)) {
    throw new Error("Invalid GitHub owner or repository name.");
  }
  if (branch && !isValidGitBranch(branch)) {
    throw new Error("Invalid Git branch name.");
  }
}

function assertTokenFormat(token) {
  if (typeof token !== "string" || !token.trim()) {
    throw new Error("GitHub token is missing.");
  }
  if (/[\r\n]/.test(token)) {
    throw new Error("Invalid GitHub token format.");
  }
}

export async function githubRequest(path, token, options = {}) {
  assertTokenFormat(token);
  const { method = "GET", body = null, fetchImpl = fetch } = options;

  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token.trim()}`,
    "X-GitHub-Api-Version": "2022-11-28"
  };

  if (body !== null) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetchImpl(`${GITHUB_API_BASE}${path}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined
  });

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const safeMsg =
      typeof data?.message === "string" && data.message.length < 200
        ? data.message
        : `GitHub API error (${response.status})`;
    const err = new Error(safeMsg);
    err.status = response.status;
    throw err;
  }

  return data;
}

export async function verifyToken(token, fetchImpl = fetch) {
  const data = await githubRequest("/user", token, { fetchImpl });
  if (!data || typeof data.login !== "string") {
    throw new Error("Unexpected response from GitHub user endpoint.");
  }
  return data;
}

export async function listUserRepos(token, fetchImpl = fetch) {
  const data = await githubRequest(
    "/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator",
    token,
    { fetchImpl }
  );
  if (!Array.isArray(data)) {
    throw new Error("Unexpected response from GitHub repositories endpoint.");
  }
  return data;
}

export async function createRepo(token, name, isPrivate = false, fetchImpl = fetch) {
  if (!isValidGitHubOwnerOrRepo(name)) {
    throw new Error("Invalid repository name.");
  }
  const data = await githubRequest("/user/repos", token, {
    method: "POST",
    body: {
      name: name.trim(),
      private: Boolean(isPrivate),
      auto_init: true,
      description: "LeetCode solutions synced automatically"
    },
    fetchImpl
  });
  if (!data || typeof data.full_name !== "string") {
    throw new Error("Unexpected response when creating GitHub repository.");
  }
  return data;
}

export async function getRepoInfo(token, owner, repo, fetchImpl = fetch) {
  assertRepoCoordinates(owner, repo);
  const data = await githubRequest(
    `/repos/${encodeURIComponent(owner.trim())}/${encodeURIComponent(repo.trim())}`,
    token,
    { fetchImpl }
  );
  if (!data || typeof data.default_branch !== "string") {
    throw new Error("Unexpected response from GitHub repository endpoint.");
  }
  return data;
}

export async function getFileSha(token, owner, repo, branch, path, fetchImpl = fetch) {
  assertRepoCoordinates(owner, repo, branch);
  const encodedPath = encodeGitHubPath(path);
  const query = branch ? `?ref=${encodeURIComponent(branch.trim())}` : "";
  try {
    const data = await githubRequest(
      `/repos/${encodeURIComponent(owner.trim())}/${encodeURIComponent(repo.trim())}/contents/${encodedPath}${query}`,
      token,
      { fetchImpl }
    );
    return typeof data?.sha === "string" ? data.sha : null;
  } catch (err) {
    if (err.status === 404) {
      return null;
    }
    throw err;
  }
}

export async function upsertFile(
  token,
  { owner, repo, branch, path, content, message },
  fetchImpl = fetch
) {
  assertRepoCoordinates(owner, repo, branch);
  const encodedPath = encodeGitHubPath(path);
  const endpoint = `/repos/${encodeURIComponent(owner.trim())}/${encodeURIComponent(repo.trim())}/contents/${encodedPath}`;
  const encodedContent = encodeBase64Utf8(content);

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const sha = await getFileSha(token, owner, repo, branch, path, fetchImpl);
    const payload = {
      message: String(message || "Update LeetCode solution").slice(0, 500),
      content: encodedContent,
      ...(branch ? { branch: branch.trim() } : {}),
      ...(sha ? { sha } : {})
    };

    try {
      return await githubRequest(endpoint, token, {
        method: "PUT",
        body: payload,
        fetchImpl
      });
    } catch (err) {
      if (err.status === 409 && attempt === 0) {
        continue;
      }
      throw err;
    }
  }
}
