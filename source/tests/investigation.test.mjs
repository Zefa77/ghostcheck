import assert from 'node:assert/strict';
import test from 'node:test';
import * as investigation from '../engine/investigation.mjs';

test('an email investigation distinguishes direct evidence, profile links, signup signals and breaches', () => {
  const link = { title: 'GitHub · @example', source: 'GitHub', detail: 'Exact public email', url: 'https://github.com/example', evidence: 'https://github.com/example', pivot: 'example' };
  const model = investigation.emailInvestigation('a@example.net', {
    githubEmail: { links: [link] },
    githubCommits: { links: [{ ...link, source: 'GitHub commits', evidence: 'https://github.com/example/repo/commit/123' }] },
    connections: { links: [{ ...link, title: 'Published link', source: 'Gravatar' }] },
    registrations: [{ source: 'Spotify', status: 'registered' }, { source: 'X', status: 'unavailable' }],
    results: [{ title: 'Example breach', date: '2024-01-01', categories: ['Email addresses'], url: 'https://haveibeenpwned.com/Breach/Example' }],
    status: 'checked',
  });
  assert.equal(model.email, 'a@example.net');
  assert.deepEqual(model.branches.map(branch => [branch.title, branch.items.length]), [
    ['Direct email evidence', 1], ['Gravatar links', 1], ['Registration signals', 1], ['Known breaches', 1],
  ]);
  assert.equal(model.branches[0].items[0].sources.length, 2);
  assert.equal(model.branches[0].items[0].pivot, 'example');
  assert.equal(model.branches[2].items[0].url, undefined);
  assert.match(model.branches[3].items[0].detail, /Email addresses/);
  assert.equal(model.incomplete, true);
});

test('unknown breach coverage stays distinct from a completed zero-result check', () => {
  assert.equal(investigation.emailInvestigation('a@example.net', { status: 'manual' }).breachCoverage, 'Breach lookup not run.');
  assert.equal(investigation.emailInvestigation('a@example.net', { status: 'checked', results: [] }).breachCoverage, 'No known breaches returned.');
  assert.equal(investigation.emailInvestigation('a@example.net', { status: 'limited' }).incomplete, true);
  assert.deepEqual(investigation.emailInvestigation('a@example.net', {}).branches, []);
});
