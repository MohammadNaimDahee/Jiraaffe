/**
 * Jira API service.
 * All requests go through the Vite dev proxy at /jira-api to avoid CORS.
 * The real Jira URL and PAT are forwarded as custom headers, never embedded in code.
 */

const STORAGE_KEY_URL = 'jira_url';
const STORAGE_KEY_TOKEN = 'jira_token';

/** Delay between paginated API calls (ms) to avoid rate limits */
const REQUEST_DELAY_MS = 1500;

/** Max retry attempts on rate-limit (429) or server error (5xx) */
const MAX_RETRIES = 3;

/** Base backoff delay in ms (doubled on each retry) */
const BACKOFF_BASE_MS = 3000;

export function getCredentials() {
  return {
    url: sessionStorage.getItem(STORAGE_KEY_URL) || '',
    token: sessionStorage.getItem(STORAGE_KEY_TOKEN) || '',
  };
}

export function saveCredentials(url, token) {
  sessionStorage.setItem(STORAGE_KEY_URL, url.replace(/\/+$/, ''));
  sessionStorage.setItem(STORAGE_KEY_TOKEN, token);
}

export function clearCredentials() {
  sessionStorage.removeItem(STORAGE_KEY_URL);
  sessionStorage.removeItem(STORAGE_KEY_TOKEN);
}

export function hasCredentials() {
  const { url, token } = getCredentials();
  return !!(url && token);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ─── Core fetch helpers ──────────────────────────────────────────────

async function jiraFetch(path, options = {}, retries = MAX_RETRIES) {
  const { url, token } = getCredentials();
  if (!url || !token) throw new Error('Not authenticated');

  const { method = 'GET', body } = options;

  const fetchOptions = {
    method,
    headers: {
      'Accept': 'application/json',
      'Content-Type': 'application/json',
      'X-Jira-Target': url,
      'X-Jira-Token': token,
    },
  };

  if (body !== undefined) {
    fetchOptions.body = JSON.stringify(body);
  }

  const resp = await fetch(`/jira-api/rest/api/2/${path}`, fetchOptions);

  // Rate-limited or server error — retry with exponential backoff
  if ((resp.status === 429 || resp.status >= 500) && retries > 0) {
    const attempt = MAX_RETRIES - retries + 1;
    const retryAfter = resp.headers.get('Retry-After');
    const waitMs = retryAfter
      ? parseInt(retryAfter, 10) * 1000
      : BACKOFF_BASE_MS * Math.pow(2, attempt - 1);

    console.warn(
      `[jiraApi] Rate limited (${resp.status}). Retrying in ${waitMs}ms (attempt ${attempt}/${MAX_RETRIES})`
    );
    await sleep(waitMs);
    return jiraFetch(path, options, retries - 1);
  }

  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    const err = new Error(`Jira API error: HTTP ${resp.status} — ${text}`);
    err.status = resp.status;
    // Try to parse structured error for 400 responses (e.g. missing required fields)
    try {
      err.jiraErrors = JSON.parse(text);
    } catch {
      err.jiraErrors = null;
    }
    throw err;
  }

  // Some endpoints (201/204) may return empty or non-JSON bodies
  const text = await resp.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// ─── Auth ────────────────────────────────────────────────────────────

export async function fetchCurrentUser() {
  return jiraFetch('myself');
}

// ─── Issue list ──────────────────────────────────────────────────────

/**
 * Fetch all assigned issues with rate-limit-safe pagination.
 * Calls onProgress(loadedCount, totalCount) after each page.
 */
export async function fetchAllMyIssues(onProgress) {
  const issues = [];
  let startAt = 0;
  const maxResults = 50;

  while (true) {
    const jql = encodeURIComponent('assignee = currentUser() ORDER BY updated DESC');
    const fields = 'summary,status,priority,project,updated,created,issuetype,labels';
    const data = await jiraFetch(
      `search?jql=${jql}&fields=${fields}&startAt=${startAt}&maxResults=${maxResults}`
    );

    for (const issue of data.issues) {
      issues.push(normalizeIssue(issue));
    }

    if (onProgress) {
      onProgress(issues.length, data.total);
    }

    if (startAt + maxResults >= data.total) break;
    startAt += maxResults;

    await sleep(REQUEST_DELAY_MS);
  }

  return issues;
}

// ─── Single issue detail ─────────────────────────────────────────────

/**
 * Fetch a single issue with full detail including rendered HTML fields.
 * Uses expand=renderedFields to get Jira wiki markup rendered as HTML.
 */
export async function fetchIssueDetail(issueKey) {
  const data = await jiraFetch(
    `issue/${issueKey}?fields=summary,status,priority,project,updated,created,issuetype,labels,description,assignee,reporter,comment,customfield_10414&expand=renderedFields`
  );

  const rendered = data.renderedFields || {};

  return {
    ...normalizeIssue(data),
    description: data.fields?.description || '',
    descriptionHtml: rendered.description || '',
    assignee: data.fields?.assignee?.displayName || 'Unassigned',
    reporter: data.fields?.reporter?.displayName || '',
    // Preserve raw custom fields so the transition form can pre-fill values
    rawFields: data.fields || {},
    comments: (data.fields?.comment?.comments || []).map((c, idx) => {
      // renderedFields.comment.comments is a parallel array with rendered HTML
      const renderedComments = rendered.comment?.comments || [];
      return normalizeComment(c, renderedComments[idx]);
    }),
  };
}

// ─── Transitions (status changes) ────────────────────────────────────

/**
 * Get available status transitions for an issue.
 * Also fetches transition fields to know which ones require extra input.
 */
export async function fetchTransitions(issueKey) {
  const data = await jiraFetch(`issue/${issueKey}/transitions?expand=transitions.fields`);
  return (data.transitions || []).map((t) => ({
    id: t.id,
    name: t.name,
    to: {
      name: t.to?.name || t.name,
      category: t.to?.statusCategory?.name?.toLowerCase() || '',
    },
    // Fields required/allowed for this transition
    fields: t.fields || {},
    hasFields: Object.keys(t.fields || {}).length > 0,
    hasRequiredFields: Object.values(t.fields || {}).some((f) => f.required),
  }));
}

/**
 * Perform a status transition on an issue, optionally with extra fields.
 */
export async function doTransition(issueKey, transitionId, fields = null) {
  const body = { transition: { id: transitionId } };
  if (fields) {
    body.fields = fields;
  }
  return jiraFetch(`issue/${issueKey}/transitions`, {
    method: 'POST',
    body,
  });
}

// ─── Comments ────────────────────────────────────────────────────────

/**
 * Add a comment to an issue (plain text or Jira wiki markup).
 */
export async function addComment(issueKey, bodyText) {
  const data = await jiraFetch(`issue/${issueKey}/comment`, {
    method: 'POST',
    body: { body: bodyText },
  });
  // Jira Server may return the created comment or null
  if (data) {
    return normalizeComment(data, null);
  }
  // If no response body, return a synthetic comment so the UI can show it
  return {
    id: 'temp-' + Date.now(),
    author: 'You',
    body: bodyText,
    bodyHtml: '',
    created: new Date().toISOString(),
    updated: new Date().toISOString(),
  };
}

/**
 * Fetch comments for an issue (with rendered HTML bodies).
 */
export async function fetchComments(issueKey) {
  const data = await jiraFetch(
    `issue/${issueKey}?fields=comment&expand=renderedFields`
  );
  const rendered = data.renderedFields || {};
  const comments = data.fields?.comment?.comments || [];
  const renderedComments = rendered.comment?.comments || [];

  return comments.map((c, idx) => normalizeComment(c, renderedComments[idx]));
}

// ─── Normalizers ─────────────────────────────────────────────────────

function normalizeIssue(issue) {
  const fields = issue.fields || {};
  return {
    id: issue.id,
    key: issue.key,
    summary: fields.summary || '',
    status: fields.status?.name || '',
    statusCategory: fields.status?.statusCategory?.name?.toLowerCase() || '',
    priority: fields.priority?.name || '',
    project: fields.project?.key || '',
    projectName: fields.project?.name || '',
    updated: fields.updated || '',
    created: fields.created || '',
    type: fields.issuetype?.name || '',
    labels: fields.labels || [],
  };
}

function normalizeComment(comment, renderedComment) {
  return {
    id: comment.id,
    author: comment.author?.displayName || comment.author?.name || 'Unknown',
    body: comment.body || '',
    bodyHtml: renderedComment?.body || '',
    created: comment.created || '',
    updated: comment.updated || '',
  };
}

/**
 * Categorize an issue into one of: 'active', 'todo', 'done'
 */
export function categorizeIssue(issue) {
  const cat = issue.statusCategory;
  const status = issue.status.toLowerCase();

  if (
    cat === 'done' ||
    status === 'done' ||
    status === 'closed' ||
    status === 'obsolete' ||
    status === 'resolved'
  ) {
    return 'done';
  }

  if (cat === 'in progress' || status === 'in progress') {
    return 'active';
  }

  return 'todo';
}
