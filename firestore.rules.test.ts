import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import blueprint from './firebase-blueprint.json' with { type: 'json' };

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const draftPath = path.resolve(process.cwd(), 'DRAFT_firestore.rules');

function readActiveRules(): string {
  if (fs.existsSync(rulesPath)) return fs.readFileSync(rulesPath, 'utf8');
  return fs.readFileSync(draftPath, 'utf8');
}

test('Firestore rules enforce global default-deny and verified email checks', () => {
  const rules = readActiveRules();
  assert.match(rules, /rules_version = '2';/);
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
  assert.match(rules, /mamidwarsir22@gmail\.com/);
});

test('Every collection in firebase-blueprint.json has an explicit match block in Firestore rules', () => {
  const rules = readActiveRules();
  const collectionKeys = Object.keys(blueprint.firestore).map((p) => p.split('/')[1]);
  for (const col of collectionKeys) {
    assert.ok(
      rules.includes(`match /${col}/`),
      `Missing match block for collection /${col}`
    );
  }
});

test('Dirty Dozen security invariants are structurally enforced in rules', () => {
  const rules = readActiveRules();
  // 1. No self-assigned admin/manager/staff without invite
  assert.match(rules, /incoming\(\)\.role == 'customer'/);
  assert.match(rules, /staff_invites/);
  // 2. Shadow update protection via hasOnly() on all entities
  assert.ok(rules.includes('keys().hasOnly('));
  assert.ok(rules.includes('affectedKeys().hasOnly('));
  // 3. Atomic room_locks & payment_locks checks via existsAfter
  assert.match(rules, /existsAfter\(\/databases\/\$\(database\)\/documents\/room_locks/);
  assert.match(rules, /existsAfter\(\/databases\/\$\(database\)\/documents\/payment_locks/);
  // 4. Temporal integrity via request.time
  assert.match(rules, /== request\.time/);
  // 5. Terminal state locking on bookings
  assert.match(rules, /\!\(existing\(\)\.status in \['checked_out', 'cancelled', 'no_show'\]\)/);
  // 6. No blanket allow read/list: if isSignedIn()
  assert.equal(/allow\s+(read|list)\s*:\s*if\s+(true|isSignedIn\(\))\s*;/.test(rules), false);
});
