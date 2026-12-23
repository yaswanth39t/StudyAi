import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

/**
 * Static verification of the hardened Firestore rules contract against the
 * "Dirty Dozen" invariants documented in security_spec.md.
 */
const rules = fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');

test('rules start with rules_version 2 and default-deny safety net', () => {
  assert.match(rules, /rules_version\s*=\s*'2';/);
  assert.match(rules, /match\s+\/\{document=\*\*\}\s*\{\s*allow read, write:\s*if false;\s*\}/);
});

test('all user subcollections exist and enforce owner-only list queries', () => {
  const collections = [
    'materials',
    'summaries',
    'flashcards',
    'quizzes',
    'attempts',
    'studySchedules',
    'progress',
    'chatSessions',
  ];
  for (const col of collections) {
    assert.match(rules, new RegExp(`match\\s+/${col}/\\{`), `Missing match block for ${col}`);
  }
  const listMatches = rules.match(/allow list: if isOwner\(userId\) && existing\(\)\.ownerId == request\.auth\.uid;/g) || [];
  assert.equal(listMatches.length, collections.length);
});

test('attempts and progress are immutable, quizzes lock terminal completed state', () => {
  assert.match(rules, /match \/attempts\/\{attemptId\}[\s\S]*?allow update: if false;/);
  assert.match(rules, /match \/progress\/\{progressId\}[\s\S]*?allow update: if false;/);
  assert.match(rules, /existing\(\)\.status == 'ready'\s*&&\s*incoming\(\)\.status == 'completed'/);
});

test('strict email verification, ID regex guard, and server timestamps enforced', () => {
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
  assert.match(rules, /id\.matches\('\^\[a-zA-Z0-9_\\\\-\]\+\$'\)/);
  assert.match(rules, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rules, /incoming\(\)\.updatedAt == request\.time/);
});

test('no blanket signed-in reads or shadow-field updates exist', () => {
  assert.doesNotMatch(rules, /allow\s+(read|list|get):\s*if\s*isSignedIn\(\)\s*;/);
  assert.match(rules, /incoming\(\)\.keys\(\)\.hasOnly\(/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(/);
});
