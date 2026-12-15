// Rebuilds CONTRIBUTORS.md from the repo's history on GitHub.
// Runs automatically after every merge to main (.github/workflows/contributors.yml).
// Run it yourself: GITHUB_TOKEN=<token> node tools/update_contributors.mjs   (Node 18+)
//              or: USE_GH_CLI=1 node tools/update_contributors.mjs   (uses the GitHub CLI's login)
//
// A contribution is a pull request of yours that was merged, a commit you made straight
// to main, or a pull request you reviewed and merged as a maintainer.
// Bots and AI helpers are listed separately so they don't crowd the people.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const REPO = process.env.GITHUB_REPOSITORY || 'Git-Ganesh123/UnimelbGuide';
const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
const OUT = 'CONTRIBUTORS.md';

async function get(path) {
  const url = `repos/${REPO}${path ? '/' + path : ''}`;
  if (process.env.USE_GH_CLI) return JSON.parse(execFileSync('gh', ['api', url], { encoding: 'utf8', maxBuffer: 1 << 26 }));
  const res = await fetch(`https://api.github.com/${url}`, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'contributors-table', ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}) },
  });
  if (!res.ok) throw new Error(`GitHub API ${path}: ${res.status} ${await res.text()}`);
  return res.json();
}
async function all(path) {
  const out = [];
  for (let page = 1; ; page++) {
    const batch = await get(`${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`);
    out.push(...batch);
    if (batch.length < 100) return out;
  }
}

// Who counts as a helper rather than a person
const AI_EMAILS = /@anthropic\.com$/i;
const isBot = (login) => /\[bot\]$/i.test(login || '');

const people = new Map(); // login -> { prs, commits, merges }
const helpers = new Map(); // name -> { what, count }
const person = (login) => {
  if (!people.has(login)) people.set(login, { prs: 0, commits: 0, merges: 0 });
  return people.get(login);
};
const helper = (name, what) => {
  if (!helpers.has(name)) helpers.set(name, { what, count: 0 });
  helpers.get(name).count++;
};

const branch = (await get('')).default_branch;

// 1. Merged pull requests
const prs = (await all(`pulls?state=closed&base=${branch}`)).filter((p) => p.merged_at);
const prCommits = new Set();
for (const p of prs) {
  for (const c of await all(`pulls/${p.number}/commits`)) prCommits.add(c.sha);
  if (p.merge_commit_sha) prCommits.add(p.merge_commit_sha); // a squash merge's commit belongs to the PR, not a direct commit
  const author = p.user?.login;
  // This table's own update PRs don't count for anyone (otherwise merging one would change the table again)
  if (author === 'github-actions[bot]' || p.head?.ref === 'bot/update-contributors') continue;
  if (isBot(author)) helper(author.replace(/\[bot\]$/i, ''), 'automatic updates');
  else if (author) person(author).prs++;
  const by = (await get(`pulls/${p.number}`)).merged_by?.login; // the list doesn't include who merged
  if (by && !isBot(by) && by !== author) person(by).merges++;
}

// 2. Commits made straight to the main branch (not part of a pull request, not merges)
for (const c of await all(`commits?sha=${branch}`)) {
  if (c.parents.length > 1 || prCommits.has(c.sha)) continue;
  const email = c.commit.author?.email || '';
  const login = c.author?.login;
  if (login === 'github-actions[bot]') continue;
  if (AI_EMAILS.test(email)) helper('Claude', 'AI coding assistant, working for the maintainer');
  else if (isBot(login)) helper(login.replace(/\[bot\]$/i, ''), 'automatic updates');
  else if (login) person(login).commits++;
}

// 3. Write the table
const owner = REPO.split('/')[0];
if (!people.has(owner)) person(owner); // the maintainer is always listed
const rows = [...people.entries()]
  .map(([login, s]) => ({ login, ...s, total: s.prs + s.commits + s.merges }))
  .sort((a, b) => b.total - a.total || a.login.localeCompare(b.login));

const lines = [
  '# Contributors',
  '',
  'Everyone who has helped build UniMelb Campus Sim. Thank you! 🎉',
  '',
  '![Site visitors](https://ganeshsitecount.goatcounter.com/counter/TOTAL.svg) <sub>visits to the site, counted without cookies</sub>',
  '',
  '> This file updates itself every time a pull request is merged. Please don\'t edit it by hand:',
  '> your change would be overwritten. Want to be on it? See [CONTRIBUTING.md](CONTRIBUTING.md).',
  '',
  '| | Contributor | Contributions | Pull requests | Direct commits | Reviewed & merged |',
  '|---|---|---:|---:|---:|---:|',
  ...rows.map((r) => `| <img src="https://github.com/${r.login}.png?size=48" width="32" height="32" alt=""> | [@${r.login}](https://github.com/${r.login})${r.login === owner ? ' (maintainer)' : ''} | **${r.total}** | ${r.prs} | ${r.commits} | ${r.merges} |`),
  '',
];
if (helpers.size) {
  lines.push('### Helpers', '', '| Helper | What it does | Commits or pull requests |', '|---|---|---:|');
  for (const [name, h] of [...helpers.entries()].sort((a, b) => b[1].count - a[1].count)) lines.push(`| ${name} | ${h.what} | ${h.count} |`);
  lines.push('');
}
lines.push(`<sub>Counted from merged pull requests and commits on \`${branch}\`.</sub>`, '');
const md = lines.join('\n');

let old = '';
try { old = readFileSync(OUT, 'utf8'); } catch {}
if (old === md) console.log('CONTRIBUTORS.md is already up to date');
else { writeFileSync(OUT, md); console.log(`CONTRIBUTORS.md updated: ${rows.length} people, ${helpers.size} helpers`); }
