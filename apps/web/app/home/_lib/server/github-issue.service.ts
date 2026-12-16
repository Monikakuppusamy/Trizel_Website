import 'server-only';

import type { FeedbackPriority, FeedbackSeverity, SubmitFeedbackData } from '../schemas/feedback.schema';

export class GitHubApiError extends Error {
  constructor(
    public status: number,
    public endpoint: string,
    message: string,
  ) {
    super(message);
    this.name = 'GitHubApiError';
  }
}

interface GitHubEnv {
  token: string;
  owner: string;
  repo: string;
  env: string;
}

function getEnv(): GitHubEnv {
  const token = process.env.GITHUB_TOKEN;
  const owner = process.env.GITHUB_REPO_OWNER;
  const repo = process.env.GITHUB_REPO_NAME;

  if (!token) throw new Error('GitHub feedback service misconfigured: missing GITHUB_TOKEN');
  if (!owner) throw new Error('GitHub feedback service misconfigured: missing GITHUB_REPO_OWNER');
  if (!repo) throw new Error('GitHub feedback service misconfigured: missing GITHUB_REPO_NAME');

  const env = process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ?? 'unknown';
  return { token, owner, repo, env };
}

function authHeaders(token: string): HeadersInit {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json',
  };
}

export function buildLabels(
  input: SubmitFeedbackData,
  module: string,
  priority: FeedbackPriority,
): string[] {
  const { env } = getEnv();
  const labels: string[] = [
    'uat-feedback',
    input.type,
    `priority:${priority}`,
    `severity:${input.severity}`,
    `module:${module}`,
    `env:${env}`,
  ];

  if (env === 'qa' || env === 'production') {
    labels.push('lovisa');
  } else {
    labels.push('nagi');
  }

  return labels;
}

export async function createIssue(params: {
  title: string;
  body: string;
  labels: string[];
}): Promise<{ number: number; html_url: string }> {
  const { token, owner, repo } = getEnv();
  const endpoint = `https://api.github.com/repos/${owner}/${repo}/issues`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({
      title: params.title,
      body: params.body,
      labels: params.labels,
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new GitHubApiError(
      response.status,
      '/issues',
      text || `${response.status} ${response.statusText}`,
    );
  }

  const json = (await response.json()) as { number: number; html_url: string };
  return { number: json.number, html_url: json.html_url };
}

export async function addIssueComment(
  issueNumber: number,
  body: string,
): Promise<void> {
  const { token, owner, repo } = getEnv();
  const endpoint = `https://api.github.com/repos/${owner}/${repo}/issues/${issueNumber}/comments`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ body }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new GitHubApiError(
      response.status,
      `/issues/${issueNumber}/comments`,
      text || `${response.status} ${response.statusText}`,
    );
  }
}