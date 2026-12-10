import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { URL } from 'node:url';
import ts from 'typescript';

const module = { exports: {} };
const source = readFileSync(new URL('../lib/horseAccess.ts', import.meta.url), 'utf8');
vm.runInNewContext(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText, { module, exports: module.exports });
const { getResponsibleUsersForHorse, getVisibleHorsesForUser, isHorseResponsible } = module.exports;

function fixture(membership) {
  return {
    horses: [
      { id: 'horse-a', stableId: 'stable-a', name: 'Saga' },
      { id: 'horse-b', stableId: 'stable-b', name: 'Saga' },
    ],
    users: { rider: { id: 'rider', name: 'Ryttaren', membership, horses: ['Saga'] } },
    horseResponsibilities: [],
  };
}

test('same-name horse in another stable does not become a responsibility', () => {
  const state = fixture([{ stableId: 'stable-b', horseIds: ['horse-b'] }]);
  assert.equal(isHorseResponsible(state, 'horse-a', 'rider'), false);
  assert.equal(getResponsibleUsersForHorse(state, 'horse-a').length, 0);
  assert.equal(getVisibleHorsesForUser(state, 'stable-a', 'rider', 'responsible').length, 0);
  assert.equal(isHorseResponsible(state, 'horse-b', 'rider'), true);
});

test('explicit horse IDs take precedence over legacy horse names in the same stable', () => {
  const state = fixture([{ stableId: 'stable-a', horseIds: ['other-horse'] }]);
  assert.equal(isHorseResponsible(state, 'horse-a', 'rider'), false);
  state.users.rider.membership[0].horseIds = ['horse-a'];
  state.users.rider.horses = [];
  assert.equal(isHorseResponsible(state, 'horse-a', 'rider'), true);
});

test('legacy horse name still works for a member without explicit horse IDs', () => {
  const state = fixture([{ stableId: 'stable-a' }]);
  assert.equal(isHorseResponsible(state, 'horse-a', 'rider'), true);
  assert.equal(isHorseResponsible(state, 'horse-b', 'rider'), false);
});

test('explicit horse responsibility remains authoritative', () => {
  const state = fixture([]);
  state.users.rider.horses = [];
  state.horseResponsibilities.push({ horseId: 'horse-a', userId: 'rider', kind: 'Medryttare' });
  assert.equal(isHorseResponsible(state, 'horse-a', 'rider'), true);
});
