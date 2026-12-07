import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { artifactFor } from '../worker/artifacts.js';

const [flag, file, ...extra] = process.argv.slice(2);
if (flag !== '--publish' || !file || extra.length) {
  throw new Error('Usage: node scripts/publish.js --publish PATH_TO_REVIEWED_ARTIFACT');
}
const { ROCKY_PUBLISH_REPO: repo, ROCKY_PUBLISH_BRANCH: branch, ROCKY_PUBLISH_TOKEN: token } = process.env;
if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? '') || repo.split('/').some(part => ['.', '..'].includes(part)) ||
    !branch || !token) throw new Error('Publishing requires a repository, branch, and fine-grained token.');
const filename = basename(file);
if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}\.(svg|mid|js)$/.test(filename)) throw new Error('Invalid filename.');
const bytes = await readFile(file);
const match = ['art', 'midi', 'score'].flatMap(kind => [0, 1, 2].map(choice => artifactFor(kind, choice)))
  .find(artifact => filename.endsWith('.' + artifact.format) && artifact.body === bytes.toString('base64'));
if (!match) throw new Error('The file does not match a current Rocky Land generator output.');
const url = new URL(`https://api.github.com/repos/${repo}/contents/rocky-artifacts/${filename}`);
const headers = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' };
const options = { headers, redirect: 'error', signal: AbortSignal.timeout(10000) };
const check = new URL(url);
check.searchParams.set('ref', branch);
const existing = await fetch(check, options);
if (existing.status !== 404) throw new Error(`Cannot create this path: GitHub lookup returned ${existing.status}.`);
const result = await fetch(url, { ...options, method: 'PUT',
  body: JSON.stringify({ message: `Publish ${match.title}`, branch, content: match.body }) });
if (result.status !== 201) throw new Error(`GitHub did not create the file (HTTP ${result.status}).`);
console.log(`Created rocky-artifacts/${filename} on ${branch}.`);
