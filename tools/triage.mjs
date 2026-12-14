// Pull request triage, run by .github/workflows/triage.yml.
//
// Routine pull requests are approved and merged automatically once every check passes:
//   • data PRs that only add or edit places, start points or building notes in data/community.json
//   • the contributors bot's CONTRIBUTORS.md update
//   • small docs fixes (up to 40 lines of README, CONTRIBUTING or docs/*.md, no new links)
// Everything else is labelled "needs-owner" and waits for the maintainer.
//
// Safety: this script never runs or imports code from a pull request. It only reads the PR's
// file list and file contents through the GitHub API, as data.
//
// Usage (in the workflow):
//   node tools/triage.mjs label <pr-number>     label the PR and explain what happens next
//   node tools/triage.mjs merge <head-sha>      after checks pass: approve and merge if routine
//   node tools/triage.mjs check <pr-number>     dry run: say what would happen, change nothing
//                                                (locally: USE_GH_CLI=1 node tools/triage.mjs check 7)

const REPO = process.env.GITHUB_REPOSITORY || 'Git-Ganesh123/UnimelbGuide';
const TOKEN = process.env.GITHUB_TOKEN;
const OWNER = REPO.split('/')[0];
const MAX_NEW_ENTRIES = 10;

async function api(path, opts = {}) {
  // Local dry runs can borrow the GitHub CLI's login (read-only: GET requests only)
  if (process.env.USE_GH_CLI && !opts.method) {
    const { execFileSync } = await import('node:child_process');
    return JSON.parse(execFileSync('gh', ['api', path.startsWith('repos/') ? path : `repos/${REPO}/${path}`], { encoding: 'utf8', maxBuffer: 1 << 26 }));
  }
  if (process.env.USE_GH_CLI) throw new Error('dry run: refusing to change anything');
  const res = await fetch(`https://api.github.com/${path.startsWith('repos/') ? path : `repos/${REPO}/${path}`}`, {
    ...opts,
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${TOKEN}`, 'User-Agent': 'pr-triage', ...(opts.headers || {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (!res.ok) throw new Error(`${opts.method || 'GET'} ${path}: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}
const post = (path, body, method = 'POST') => api(path, { method, body });

async function fileAt(repo, path, ref) {
  try {
    const f = await api(`repos/${repo}/contents/${path}?ref=${ref}`);
    return Buffer.from(f.content, 'base64').toString('utf8');
  } catch { return null; }
}

// ---- Rules ---------------------------------------------------------------------------------
const ENTRY_KEYS = {
  places: ['name', 'category', 'lat', 'lon', 'note'],
  startPoints: ['name', 'type', 'lat', 'lon', 'facing', 'note'],
  buildingNotes: ['match', 'note'],
};
const keyOf = (e) => e.name ?? e.match;
// Not swearing, but not something to publish without a person reading it first: insults,
// drugs, violence and people's private details
const REVIEW_WORDS = /\b(hate[sd]?|kill(s|ed|ing)?|die[sd]?|dead|los(er|ers)|idiots?|stupid|dumb|ugly|suck(s|ed)?|trash|scam(s|mer)?|drugs?|weed|vap(e|es|ing)|cheat(ing)?|lives here|house of|home of|room \d+ is|phone|number|address|snapchat|insta(gram)?|discord|whatsapp|telegram)\b/i;

export function checkCommunity(baseText, headText) {
  const why = [];
  let base, head;
  try { base = JSON.parse(baseText); } catch { return ['the current data/community.json could not be read']; }
  try { head = JSON.parse(headText); } catch { return ['data/community.json is not valid JSON']; }
  let added = 0;
  for (const [campus, block] of Object.entries(head)) {
    if (campus.startsWith('_')) {
      if (JSON.stringify(block) !== JSON.stringify(base[campus])) why.push(`it changes the "${campus}" instructions block`);
      continue;
    }
    if (!base[campus]) { why.push(`it adds a new campus "${campus}"`); continue; }
    for (const section of Object.keys(block)) if (!ENTRY_KEYS[section]) why.push(`it adds a new section "${campus}.${section}"`);
    for (const [section, keys] of Object.entries(ENTRY_KEYS)) {
      const before = base[campus][section] || [], after = block[section] || [];
      const afterKeys = new Set(after.map(keyOf));
      for (const e of before) if (!afterKeys.has(keyOf(e))) why.push(`it removes or renames "${keyOf(e)}"`);
      const beforeKeys = new Set(before.map(keyOf));
      for (const e of after) {
        if (!beforeKeys.has(keyOf(e))) added++;
        for (const k of Object.keys(e)) if (!keys.includes(k)) why.push(`"${keyOf(e)}" has an unexpected field "${k}"`);
        for (const v of Object.values(e)) {
          if (typeof v === 'string' && v.length > 200) why.push(`"${keyOf(e)}" has text longer than 200 characters`);
          if (typeof v === 'string' && /https?:|www\.|@|<|>|\b(javascript|data|vbscript|file|mailto|tel)\s*:|\b[a-z0-9-]+\.(com|net|org|io|au|xyz|ly|gg|me|co|app|link|site|tk|ru)\b/i.test(v)) why.push(`"${keyOf(e)}" contains a link, email or HTML`);
          // plain text only: Latin letters (accents are fine), numbers, everyday punctuation.
          // Other scripts and invisible or right-to-left characters can hide words from the
          // language check, so a person looks at those.
          if (typeof v === 'string' && !/^[\p{Script=Latin}\p{N} .,'’&()\-\/:;!?#+%"]*$/u.test(v)) why.push(`"${keyOf(e)}" has characters outside plain text (other alphabets, emoji or hidden characters)`);
          if (typeof v === 'string' && REVIEW_WORDS.test(v)) why.push(`"${keyOf(e)}" mentions something a person should check (${v.match(REVIEW_WORDS)[0]})`);
        }
      }
    }
  }
  for (const campus of Object.keys(base)) if (!(campus in head)) why.push(`it removes the "${campus}" block`);
  if (added > MAX_NEW_ENTRIES) why.push(`it adds ${added} entries (routine PRs add up to ${MAX_NEW_ENTRIES})`);
  return why;
}

// ---- Docs fixes ----
// Markdown pages anyone can polish. The rules pages (security, conduct, licence) and anything
// under .github stay with the maintainer.
const DOC_FILE = /^(README|CONTRIBUTING)\.md$|^docs\/[\w./-]+\.md$/;
const DOC_KEEP = /^(SECURITY|CODE_OF_CONDUCT|LICEN[CS]E|CONTRIBUTORS)/i;
const MAX_DOC_LINES = 40;
export function checkDocs(files) {
  const why = [];
  let lines = 0;
  for (const f of files) {
    if (f.status !== 'modified') why.push(`it ${f.status} ${f.filename}`);
    lines += (f.additions || 0) + (f.deletions || 0);
    if (!f.patch) { why.push(`${f.filename} has no readable diff`); continue; }
    for (const line of f.patch.split('\n')) {
      if (!line.startsWith('+') || line.startsWith('+++')) continue;
      const t = line.slice(1);
      if (/https?:|www\.|\]\(|<|@|\b(javascript|data):|\b[a-z0-9-]+\.(com|net|org|io|au|xyz|ly|gg|me|co|app|link|site|tk|ru)\b/i.test(t)) why.push(`${f.filename} adds a link, email, image or HTML`);
      if (/[\u00AD\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/.test(t)) why.push(`${f.filename} adds hidden characters`);
      if (REVIEW_WORDS.test(t)) why.push(`${f.filename} mentions something a person should check (${t.match(REVIEW_WORDS)[0]})`);
    }
  }
  if (lines > MAX_DOC_LINES) why.push(`it changes ${lines} lines of docs (routine fixes change up to ${MAX_DOC_LINES})`);
  return [...new Set(why)];
}

// Returns { kind, ok, why[] }
async function classify(pr) {
  const files = [];
  for (let page = 1; ; page++) {
    const batch = await api(`pulls/${pr.number}/files?per_page=100&page=${page}`);
    files.push(...batch);
    if (batch.length < 100) break;
  }
  const names = files.map((f) => f.filename);
  const author = pr.user.login;
  const headRepo = pr.head.repo?.full_name;
  if (!headRepo) return { kind: 'unknown', ok: false, why: ['the source branch was deleted'] };

  if (author === 'github-actions[bot]' && pr.head.ref === 'bot/update-contributors' && headRepo === REPO) {
    const ok = names.length === 1 && names[0] === 'CONTRIBUTORS.md';
    return { kind: 'contributors update', ok, why: ok ? [] : ['the contributors bot changed files other than CONTRIBUTORS.md'] };
  }
  if (author === OWNER) return { kind: 'maintainer', ok: false, why: ['it was opened by the maintainer'] };

  // Small fixes to documentation (typos, clearer wording) are routine too
  if (names.length && names.every((n) => DOC_FILE.test(n) && !DOC_KEEP.test(n))) {
    const why = checkDocs(files);
    return { kind: 'docs fix', ok: why.length === 0, why };
  }

  const why = [];
  for (const f of files) {
    if (f.filename !== 'data/community.json') why.push(`it changes ${f.filename}`);
    else if (f.status !== 'modified') why.push(`it ${f.status} data/community.json`);
  }
  if (!why.length) {
    const [baseText, headText] = await Promise.all([
      fileAt(REPO, 'data/community.json', pr.base.sha),
      fileAt(headRepo, 'data/community.json', pr.head.sha),
    ]);
    why.push(...checkCommunity(baseText, headText));
  }
  return { kind: 'data', ok: why.length === 0, why: [...new Set(why)] };
}

// ---- Actions ---------------------------------------------------------------------------------
const MARK = '<!-- pr-triage -->';
async function say(pr, text) {
  const comments = await api(`issues/${pr.number}/comments?per_page=100`);
  const mine = comments.find((c) => c.user.login === 'github-actions[bot]' && c.body.includes(MARK));
  const body = `${MARK}\n${text}`;
  if (mine?.body === body) return;
  if (mine) await post(`issues/comments/${mine.id}`, { body }, 'PATCH');
  else await post(`issues/${pr.number}/comments`, { body });
}
async function setLabel(pr, add) {
  const other = add === 'auto-merge' ? 'needs-owner' : 'auto-merge';
  await post(`issues/${pr.number}/labels`, { labels: [add] });
  await api(`issues/${pr.number}/labels/${other}`, { method: 'DELETE' }).catch(() => {});
}

async function label(number) {
  const pr = await api(`pulls/${number}`);
  const c = await classify(pr);
  console.log(`#${number}: ${c.kind}, ${c.ok ? 'routine' : 'needs owner'} ${c.why.join('; ')}`);
  if (c.ok) {
    await setLabel(pr, 'auto-merge');
    if (c.kind === 'data' || c.kind === 'docs fix') await say(pr, `Thanks for contributing! 🎉 This is a routine ${c.kind === 'data' ? 'data change' : 'docs fix'}, so it will be **merged automatically** as soon as both checks (*Code and data* and *Friendly language*) pass. If a check fails, click **Details** to see what to fix, then push again.`);
  } else {
    await setLabel(pr, 'needs-owner');
    if (c.kind === 'maintainer') return;
    await say(pr, `Thanks for contributing! 🎉 This change goes beyond routine data updates, so the maintainer (@${OWNER}) will review it personally.\n\nWhy: ${c.why.join('; ')}.\n\nTip: pull requests that only add or edit places, start points or building notes in \`data/community.json\`, or make a small wording fix to the docs, are merged automatically once the checks pass.`);
    await post(`pulls/${number}/requested_reviewers`, { reviewers: [OWNER] }).catch(() => {});
  }
}

async function merge(sha) {
  const open = await api('pulls?state=open&per_page=100');
  const pr = open.find((p) => p.head.sha === sha);
  if (!pr) return console.log(`No open pull request has head ${sha}; nothing to do.`);
  const c = await classify(pr);
  if (!c.ok) return console.log(`#${pr.number} needs the owner: ${c.why.join('; ')}`);
  // Both required checks must have passed on exactly this commit
  const runs = (await api(`commits/${sha}/check-runs?per_page=100`)).check_runs;
  for (const name of ['Code and data', 'Friendly language']) {
    // only GitHub Actions' own runs of this repo's workflows count
    const latest = runs.filter((r) => r.name === name && r.app?.slug === 'github-actions').sort((a, b) => b.id - a.id)[0];
    if (latest?.conclusion !== 'success') return console.log(`#${pr.number}: "${name}" hasn't passed yet; waiting.`);
  }
  // GitHub won't let the bot approve a pull request it opened itself (the contributors
  // update), so a refused approval isn't fatal: the merge below is what counts
  await post(`pulls/${pr.number}/reviews`, { commit_id: sha, event: 'APPROVE', body: `Routine ${c.kind}: all checks passed, approved automatically.` })
    .catch((e) => console.log(`Approval skipped: ${e.message.split('\n')[0].slice(0, 160)}`));
  // sha pins the merge to the commit that was checked: a newer push makes it fail safely
  try {
    await post(`pulls/${pr.number}/merge`, { sha, merge_method: 'squash' }, 'PUT');
  } catch (e) {
    if ((await api(`pulls/${pr.number}`)).merged) return console.log(`#${pr.number} was already merged`);
    throw e;
  }
  console.log(`Merged #${pr.number} (${c.kind})`);
  if (pr.head.repo.full_name === REPO && pr.head.ref.startsWith('bot/')) await api(`git/refs/heads/${pr.head.ref}`, { method: 'DELETE' }).catch(() => {});
  // Merges made by this token don't start other workflows, so start the deploy and the contributors update
  for (const wf of ['pages.yml', 'contributors.yml']) await post(`actions/workflows/${wf}/dispatches`, { ref: pr.base.ref });
}

const [cmd, arg] = process.argv.slice(2);
if (!cmd) { /* imported for testing */ }
else if (cmd === 'label') await label(Number(arg));
else if (cmd === 'merge') await merge(arg);
else if (cmd === 'triage') { // after the checks finish: label and comment, then merge if they passed
  const pr = (await api('pulls?state=open&per_page=100')).find((p) => p.head.sha === arg);
  if (!pr) console.log(`No open pull request has head ${arg}; nothing to do.`);
  else {
    await label(pr.number);
    if (process.argv[4] === 'success') await merge(arg);
  }
}
else if (cmd === 'check') { // read-only dry run: what would happen to this PR?
  const pr = await api(`pulls/${arg}`);
  const c = await classify(pr);
  console.log(`#${arg} (${pr.user.login}): ${c.kind}: ${c.ok ? 'would merge automatically once checks pass' : 'goes to the maintainer'}${c.why.length ? ' (' + c.why.join('; ') + ')' : ''}`);
}
else { console.error('usage: triage.mjs label <pr> | merge <sha> | triage <sha> <conclusion> | check <pr>'); process.exit(2); }
