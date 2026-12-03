import assert from 'node:assert/strict';
import test from 'node:test';
import { buildRuleset, parseFilterList } from './adblock.ts';

test('network filters become blocking DNR rules', () => {
  const parsed = parseFilterList('||ads.example^');
  assert.equal(parsed.rules.length, 1);
  assert.equal(parsed.rules[0].action.type, 'block');
  assert.equal(parsed.rules[0].condition.urlFilter, '||ads.example^');
  assert.equal(parsed.rules[0].priority, 1);
});

test('exception filters become higher priority allow rules', () => {
  const parsed = parseFilterList('@@||example.com^$document');
  assert.equal(parsed.rules[0].action.type, 'allow');
  assert.deepEqual(parsed.rules[0].condition.resourceTypes, ['main_frame']);
  assert.ok(parsed.rules[0].priority > 1);
});

test('options map to resource types, party and domains', () => {
  const parsed = parseFilterList('||tracker.example^$script,third-party,domain=news.example|~safe.example');
  const condition = parsed.rules[0].condition;
  assert.deepEqual(condition.resourceTypes, ['script']);
  assert.equal(condition.domainType, 'thirdParty');
  assert.deepEqual(condition.initiatorDomains, ['news.example']);
  assert.deepEqual(condition.excludedInitiatorDomains, ['safe.example']);
});

test('cosmetic, regex and unsupported filters are skipped and counted', () => {
  const reasons: string[] = [];
  const parsed = parseFilterList([
    'example.com##.ad',
    '/banner[0-9]+/',
    '||example.com^$redirect=noop',
    '||ok.example^'
  ].join('\n'), { onSkip: (reason) => reasons.push(reason) });
  assert.equal(parsed.rules.length, 1);
  assert.equal(parsed.skipped, 3);
  assert.deepEqual(reasons, ['cosmetic', 'regex', 'unsupported-option']);
});

test('duplicate filters are emitted once and ids stay sequential', () => {
  const parsed = parseFilterList('||a.example^\n||a.example^\n||b.example^');
  assert.equal(parsed.rules.length, 2);
  assert.deepEqual(parsed.rules.map((rule) => rule.id), [1, 2]);
});

test('buildRuleset keeps every exception when the rule cap is reached', () => {
  const list = ['@@||allowed.example^', ...Array.from({ length: 10 }, (_, index) => `||ads${index}.example^`)].join('\n');
  const ruleset = buildRuleset([{ name: 'test', url: 'https://example.test/list.txt', text: list }], { maxRules: 4 });
  assert.equal(ruleset.rules.length, 4);
  assert.equal(ruleset.rules[0].action.type, 'allow');
  assert.equal(ruleset.stats.capped, true);
  assert.deepEqual(ruleset.rules.map((rule) => rule.id), [1, 2, 3, 4]);
});

test('buildRuleset reports sources for the generated file', () => {
  const ruleset = buildRuleset(
    [{ name: 'EasyList', url: 'https://easylist.to/easylist/easylist.txt', text: '||ads.example^' }],
    { now: 0 }
  );
  assert.deepEqual(ruleset.sources, [{ name: 'EasyList', url: 'https://easylist.to/easylist/easylist.txt' }]);
  assert.equal(ruleset.generatedAt, new Date(0).toISOString());
  assert.equal(ruleset.stats.rules, 1);
});
