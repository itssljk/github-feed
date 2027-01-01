// Polls itssljk's PUBLIC GitHub events and posts new ones to a Discord webhook.
// Public events only: private repositories never appear in this feed.
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const USER = "itssljk";
const WEBHOOK = process.env.DISCORD_WEBHOOK_URL;
const STATE_FILE = "state.json";
const KEEP = 200;

if (!WEBHOOK) {
  console.error("DISCORD_WEBHOOK_URL secret is not set");
  process.exit(1);
}

const res = await fetch(
  `https://api.github.com/users/${USER}/events/public?per_page=30`,
  {
    headers: {
      "User-Agent": "github-feed-poller",
      Accept: "application/vnd.github+json",
      ...(process.env.GITHUB_TOKEN
        ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` }
        : {}),
    },
  },
);
if (!res.ok) {
  console.error(`GitHub API ${res.status}`);
  process.exit(1);
}
const events = await res.json();

const seen = existsSync(STATE_FILE)
  ? new Set(JSON.parse(readFileSync(STATE_FILE, "utf8")).seen ?? [])
  : null;

const WANTED = new Set([
  "PushEvent",
  "PullRequestEvent",
  "IssuesEvent",
  "IssueCommentEvent",
  "ReleaseEvent",
  "CreateEvent",
  "ForkEvent",
  "WatchEvent",
]);

function describe(e) {
  const repo = e.repo.name;
  const repoUrl = `https://github.com/${repo}`;
  const p = e.payload ?? {};
  switch (e.type) {
    case "PushEvent": {
      const branch = (p.ref ?? "").replace("refs/heads/", "");
      const n = p.size ?? p.distinct_size ?? p.commits?.length ?? 0;
      const lines = (p.commits ?? [])
        .slice(0, 5)
        .map((c) => `[\`${c.sha.slice(0, 7)}\`](https://github.com/${repo}/commit/${c.sha}) ${c.message.split("\n")[0]}`)
        .join("\n");
      return {
        title: n > 0 ? `⬆️ ${n} commit${n === 1 ? "" : "s"} to ${repo}@${branch}` : `⬆️ Pushed to ${repo}@${branch}`,
        url: p.head ? `https://github.com/${repo}/commit/${p.head}` : repoUrl,
        description: lines || undefined,
      };
    }
    case "PullRequestEvent":
      return {
        title: `🔀 PR ${p.action}: ${p.pull_request.title}`,
        url: p.pull_request.html_url,
        description: repo,
      };
    case "IssuesEvent":
      return {
        title: `🐛 Issue ${p.action}: ${p.issue.title}`,
        url: p.issue.html_url,
        description: repo,
      };
    case "IssueCommentEvent":
      return {
        title: `💬 Comment on: ${p.issue.title}`,
        url: p.comment.html_url,
        description: repo,
      };
    case "ReleaseEvent":
      return {
        title: `🚀 Release ${p.action}: ${p.release.tag_name} (${repo})`,
        url: p.release.html_url,
        description: p.release.name || undefined,
      };
    case "CreateEvent":
      return {
        title: `✨ Created ${p.ref_type}${p.ref ? ` ${p.ref}` : ""} in ${repo}`,
        url: repoUrl,
      };
    case "ForkEvent":
      return { title: `🍴 Forked ${repo}`, url: p.forkee?.html_url ?? repoUrl };
    case "WatchEvent":
      return { title: `⭐ Starred ${repo}`, url: repoUrl };
    default:
      return null;
  }
}

const cutoff = Date.now() - 2 * 60 * 60 * 1000;
const fresh = events
  .filter(
    (e) =>
      WANTED.has(e.type) &&
      seen &&
      !seen.has(e.id) &&
      new Date(e.created_at).getTime() > cutoff,
  )
  .reverse();

for (const e of fresh) {
  const d = describe(e);
  if (!d) continue;
  const hook = await fetch(WEBHOOK, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "GitHub",
      avatar_url: "https://github.githubassets.com/images/modules/logos_page/GitHub-Mark.png",
      embeds: [{ ...d, color: 0x2ea043, timestamp: e.created_at }],
    }),
  });
  if (!hook.ok) console.error(`Discord webhook ${hook.status} for event ${e.id}`);
  await new Promise((r) => setTimeout(r, 600));
}

const all = [...new Set([...events.map((e) => e.id), ...(seen ?? [])])].slice(0, KEEP);
writeFileSync(STATE_FILE, JSON.stringify({ seen: all }, null, 2) + "\n");
console.log(
  seen === null
    ? `Seeded state with ${all.length} events, posted nothing.`
    : `Posted ${fresh.length} new event(s).`,
);
