// Keeps the project friendly for everyone: blocks swearing, slurs and sexual content
// in the repo's text files and in pull request titles and descriptions.
// Usage: node tools/content_check.mjs            (checks every tracked text file)
//        PR_TEXT="title and body" node tools/content_check.mjs
//
// The word lists are base64 encoded so this file doesn't itself contain them.
// A word list can't catch everything, so a maintainer still reviews every pull request.
// Found a false alarm (a real place name, say)? Add it to ALLOW below in your pull request
// and explain why.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const decode = (s) => JSON.parse(Buffer.from(s, 'base64').toString('utf8'));
// Blocked anywhere at the start of a word ("xyz", "xyzing", "xyzhead")
const PREFIX = decode('WyJmdWNrIiwic2hpdCIsImJpdGNoIiwiY3VudCIsIndhbmsiLCJib2xsb2NrIiwiYXNzaG9sZSIsImFyc2Vob2xlIiwiZGlja2hlYWQiLCJtb3RoZXJmIiwiY29ja3N1Y2siLCJwb3JuIiwiaGVudGFpIiwiYmxvd2pvYiIsImhhbmRqb2IiLCJqZXJrb2ZmIiwiaml6eiIsImN1bXNob3QiLCJtYXN0dXJiYXQiLCJvbmx5ZmFucyIsIm5pZ2ciLCJmYWdnb3QiLCJ3ZXRiYWNrIiwicmFwaXN0Il0=');
// Blocked as a whole word, with ordinary endings (s, es, ed, er, ing, y …)
const WORD = decode('WyJidWdnZXIiLCJiYXN0YXJkIiwidHdhdCIsInByaWNrIiwic2x1dCIsIndob3JlIiwiY3VtIiwiZGlsZG8iLCJ2aWJyYXRvciIsIm9yZ2FzbSIsImhvcm55IiwibnVkZSIsIm5ha2VkIiwiYm9vYiIsInRpdCIsInRpdHR5IiwicHVzc3kiLCJwZW5pcyIsInZhZ2luYSIsImVyb3RpYyIsImZldGlzaCIsImJkc20iLCJuc2Z3IiwieHh4IiwibWlsZiIsInJhcGUiLCJwZWRvIiwicGFlZG8iLCJwZWRvcGhpbGUiLCJuYXppIiwiZmFnIiwicmV0YXJkIiwidHJhbm55IiwiZHlrZSIsImNoaW5rIiwic3BpYyIsImtpa2UiLCJjb29uIiwiYXNzIiwiYXJzZSIsImRpY2siLCJjb2NrIiwic2V4Iiwic2V4eSIsImNyYXAiLCJwaXNzIiwiYW5hbCIsImhvZSIsInRob3QiLCJzaGFnIiwiYm9uayIsInd0ZiIsInN0ZnUiLCJreXMiLCJzdHJpcHBlciIsImVzY29ydCIsImJyb3RoZWwiLCJsaW5nZXJpZSJd');
const ENDINGS = ['', 's', 'es', 'ed', 'er', 'ers', 'ing', 'y', 'ie', 'ies', 'ty'];
// Real words and place names that look like a blocked word. Add to this, don't remove from it.
const ALLOW = new Set(['dickens', 'cockatoo', 'cockatoos', 'cocktail', 'cocktails', 'cockburn', 'hancock', 'peacock', 'sussex', 'essex', 'scunthorpe', 'shitake', 'analysis', 'analyst', 'analog', 'tittle', 'title', 'titled', 'titles', 'cocking', 'grape', 'drape']);

// Undo common tricks: numbers and symbols for letters (5h1t), and stretched letters
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };
// Undo look-alike letters: accents (fùck), full-width letters, Cyrillic and Greek letters
// that look Latin, and invisible characters slipped between letters
const LOOKALIKE = { 'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'у': 'y', 'х': 'x', 'і': 'i', 'ј': 'j', 'ѕ': 's', 'к': 'k', 'м': 'm', 'н': 'h', 'т': 't', 'в': 'b', 'ԁ': 'd', 'ɡ': 'g', 'ο': 'o', 'α': 'a', 'ε': 'e', 'ι': 'i', 'κ': 'k', 'ν': 'v', 'ρ': 'p', 'τ': 't', 'υ': 'u', 'χ': 'x', 'ѵ': 'v', 'ⅰ': 'i', 'ı': 'i' };
export const normalise = (text) => text.normalize('NFKD')
  .replace(/\p{M}+/gu, '')                                        // accents
  .replace(/[\u00AD\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '') // invisible
  .replace(/[^\x00-\x7F]/g, (ch) => LOOKALIKE[ch.toLowerCase()] ?? ch);
// Pure numbers (coordinates, sizes) are left alone; only mixed tokens like 5h1t are decoded.
const words = (text) => normalise(text).toLowerCase().split(/[^a-z0-9@$!]+/)
  .filter((t) => /[a-z]/.test(t))
  .filter((t) => !(/\d/.test(t) && /^[0-9a-f]{6,}$/.test(t))) // commit hashes, colours
  .flatMap((t) => t.replace(/[013457@$!]/g, (c) => LEET[c]).split(/[^a-z]+/))
  .filter(Boolean);
const squeeze = (w) => w.replace(/(.)\1+/g, '$1'); // fuuuuck → fuck

function blocked(w) {
  if (ALLOW.has(w)) return false;
  for (const v of new Set([w, squeeze(w)])) {
    if (PREFIX.some((p) => v.startsWith(p))) return true;
    if (WORD.some((b) => ENDINGS.some((e) => v === b + e))) return true;
  }
  return false;
}

// Returns a list of { where, word } problems found in a piece of text
export function scan(text, where) {
  const out = [];
  text.split('\n').forEach((raw, i) => {
    const line = normalise(raw);
    for (const w of words(line)) if (blocked(w)) out.push({ where: `${where}:${i + 1}`, word: w });
    // also catch s.p.a.c.e.d or s p a c e d out words (single letters in a row)
    const joined = line.toLowerCase().match(/\b(?:[a-z][ ._*-]){2,}[a-z]\b/g) || [];
    for (const j of joined) { const w = j.replace(/[^a-z]/g, ''); if (blocked(w)) out.push({ where: `${where}:${i + 1}`, word: w }); }
  });
  return out;
}

const mask = (w) => w[0] + '*'.repeat(Math.max(1, w.length - 1));

if (import.meta.url === `file://${process.argv[1]}`) {
  const SKIP = /^(vendor\/|tools\/content_check\.mjs$)|\.(png|jpe?g|gif|webp|ico|pdf|parquet|woff2?)$/i;
  const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n').filter((f) => f && !SKIP.test(f));
  const problems = [];
  for (const f of files) {
    let t; try { t = readFileSync(f, 'utf8'); } catch { continue; }
    problems.push(...scan(t, f));
  }
  if (process.env.PR_TEXT) problems.push(...scan(process.env.PR_TEXT, 'pull request title or description'));
  if (problems.length) {
    for (const p of problems) console.error(`✗ ${p.where}: "${mask(p.word)}" isn't allowed here`);
    console.error(`\n${problems.length} word(s) need changing. This project is for every student, so please keep text clean and non-sexual.`);
    console.error('If this is a false alarm (a real place name, for example), add the word to ALLOW in tools/content_check.mjs and say why in your pull request.');
    process.exit(1);
  }
  console.log(`✓ Language check passed (${files.length} files${process.env.PR_TEXT ? ' and the pull request text' : ''})`);
}
