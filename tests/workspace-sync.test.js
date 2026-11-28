const assert = require('node:assert/strict');
const test = require('node:test');
const { mergeWorkspace, normalize, encodeKey, decodeKey } = require('../workspace-sync');

const base = {
  spaces: [{ id: 'Work', name: 'Work', color: 'blue' }],
  initiatives: [{
    id: 'orbit-1', title: 'First project', notes: 'Original', status: 'Backlog', space: 'Work',
    subInitiatives: [{ id: 'sub-1', title: 'First milestone', status: 'Backlog' }]
  }],
  updatedAt: 100
};

test('simultaneous additions and independent field edits survive a merge', () => {
  const local = structuredClone(base);
  const remote = structuredClone(base);
  local.initiatives.unshift({ id: 'orbit-phone', title: 'Phone capture' });
  remote.initiatives.unshift({ id: 'orbit-mac', title: 'Mac capture' });
  local.initiatives[1].notes = 'Phone notes';
  remote.initiatives[1].subInitiatives[0].status = 'Done';
  remote.spaces[0].name = 'Product studio';
  const result = mergeWorkspace(base, local, remote);
  assert.deepEqual(result.conflicts, []);
  assert.equal(result.data.spaces[0].name, 'Product studio');
  assert.equal(result.data.initiatives.length, 3);
  const project = result.data.initiatives.find(item => item.id === 'orbit-1');
  assert.equal(project.notes, 'Phone notes');
  assert.equal(project.subInitiatives[0].status, 'Done');
});

test('same-field edits require a choice and unrelated edits still merge', () => {
  const local = structuredClone(base);
  const remote = structuredClone(base);
  local.initiatives[0].notes = 'Phone notes';
  remote.initiatives[0].notes = 'Mac notes';
  local.initiatives[0].status = 'In Progress';
  for (const preference of ['local', 'remote']) {
    const result = mergeWorkspace(base, local, remote, preference);
    assert.deepEqual(result.conflicts, ['initiatives / orbit-1 / notes']);
    assert.equal(result.data.initiatives[0].notes, preference === 'local' ? 'Phone notes' : 'Mac notes');
    assert.equal(result.data.initiatives[0].status, 'In Progress');
  }
});

test('a deletion merges cleanly unless the other device edited that item', () => {
  const local = { ...base, initiatives: [] };
  assert.deepEqual(mergeWorkspace(base, local, base).data.initiatives, []);
  const remote = structuredClone(base);
  remote.initiatives[0].status = 'In Progress';
  const result = mergeWorkspace(base, local, remote, 'remote');
  assert.deepEqual(result.conflicts, ['initiatives / orbit-1']);
  assert.equal(result.data.initiatives[0].status, 'In Progress');
});

test('legacy workspace records retain notes and get a missing child list', () => {
  const legacy = { ...base, initiatives: [{ id: 'orbit-legacy', title: 'Existing initiative', notes: 'Keep my PRD' }] };
  const data = normalize(legacy);
  assert.equal(data.initiatives[0].notes, 'Keep my PRD');
  assert.deepEqual(data.initiatives[0].subInitiatives, []);
  assert.throws(() => normalize({ ...legacy, initiatives: [...legacy.initiatives, ...legacy.initiatives] }));
});

test('connection keys preserve Unicode and reject invalid or privileged keys', () => {
  const config = { url: 'https://example.supabase.co', key: 'sb_publishable_demo', passphrase: 'مدار café' };
  assert.deepEqual(decodeKey(encodeKey(config)), config);
  assert.throws(() => decodeKey('not-a-key'));
  assert.throws(() => encodeKey({ ...config, key: 'sb_secret_demo' }));
  assert.throws(() => encodeKey({ ...config, url: 'http://example.supabase.co' }));
});
