import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { FlagKey } from '@stride/contracts';
import { describe, expect, it } from 'vitest';
import { compareVersions, evaluateFlag, rolloutBucket, type StoredRules } from './flag.evaluator';
import { FLAG_NAMES, FLAGS, isFlagName } from './flag.registry';

const def = {
  description: 'x',
  kind: 'release',
  owner: 't',
  exposeToClients: true,
  defaultEnabled: false,
} as const;
const rules = (over: Partial<StoredRules> = {}): StoredRules => ({
  enabled: true,
  rolloutPercent: 100,
  allowClients: [],
  allowPlatforms: [],
  allowRoles: [],
  minAppVersion: null,
  allowUserIds: [],
  denyUserIds: [],
  ...over,
});
const U1 = '0190a8c0-6d3a-7c1e-9b44-3f2f2c9d1a11';
const U2 = '0190a8c0-6d3a-7c1e-9b44-3f2f2c9d1a22';

describe('evaluateFlag', () => {
  it('uses the code default when no rules exist', () => {
    expect(evaluateFlag(def, 'a.b', null, {})).toBe(false);
    expect(evaluateFlag({ ...def, defaultEnabled: true }, 'a.b', null, {})).toBe(true);
  });

  it('master switch off beats everything, including the allow-list', () => {
    expect(
      evaluateFlag(def, 'a.b', rules({ enabled: false, allowUserIds: [U1] }), { userId: U1 }),
    ).toBe(false);
  });

  it('deny-list beats the allow-list and a 100% rollout', () => {
    expect(
      evaluateFlag(def, 'a.b', rules({ denyUserIds: [U1], allowUserIds: [U1] }), { userId: U1 }),
    ).toBe(false);
    expect(evaluateFlag(def, 'a.b', rules({ denyUserIds: [U1] }), { userId: U2 })).toBe(true);
  });

  it('restricts by client, platform and role; an unknown caller fails a restriction', () => {
    const r = rules({ allowClients: ['mobile'], allowPlatforms: ['ios'], allowRoles: ['admin'] });
    expect(evaluateFlag(def, 'a.b', r, { client: 'mobile', platform: 'ios', role: 'admin' })).toBe(
      true,
    );
    expect(
      evaluateFlag(def, 'a.b', r, { client: 'dashboard', platform: 'ios', role: 'admin' }),
    ).toBe(false);
    expect(
      evaluateFlag(def, 'a.b', r, { client: 'mobile', platform: 'android', role: 'admin' }),
    ).toBe(false);
    expect(evaluateFlag(def, 'a.b', r, { client: 'mobile', platform: 'ios', role: 'user' })).toBe(
      false,
    );
    expect(evaluateFlag(def, 'a.b', r, {})).toBe(false);
  });

  it('enforces the minimum app version numerically, not as text', () => {
    const r = rules({ minAppVersion: '1.10.0' });
    expect(evaluateFlag(def, 'a.b', r, { appVersion: '1.9.9' })).toBe(false);
    expect(evaluateFlag(def, 'a.b', r, { appVersion: '1.10' })).toBe(true);
    expect(evaluateFlag(def, 'a.b', r, { appVersion: '2.0.0' })).toBe(true);
    expect(evaluateFlag(def, 'a.b', r, {})).toBe(false);
    expect(compareVersions('1.10', '1.9')).toBeGreaterThan(0);
  });

  it('the allow-list bypasses only the percentage rollout, not the other gates', () => {
    const r = rules({ rolloutPercent: 0, allowUserIds: [U1] });
    expect(evaluateFlag(def, 'a.b', r, { userId: U1 })).toBe(true);
    expect(evaluateFlag(def, 'a.b', r, { userId: U2 })).toBe(false);
    expect(
      evaluateFlag(def, 'a.b', { ...r, allowClients: ['admin'] }, { userId: U1, client: 'mobile' }),
    ).toBe(false);
  });

  it('rolls out by a sticky per-user bucket that approximates the percentage', () => {
    const r = rules({ rolloutPercent: 30 });
    expect(evaluateFlag(def, 'a.b', r, { userId: U1 })).toBe(
      evaluateFlag(def, 'a.b', r, { userId: U1 }),
    );
    const ids = Array.from(
      { length: 4000 },
      (_, i) => `00000000-0000-7000-8000-${String(i).padStart(12, '0')}`,
    );
    const on = ids.filter((id) => evaluateFlag(def, 'a.b', r, { userId: id })).length;
    expect(on / ids.length).toBeGreaterThan(0.26);
    expect(on / ids.length).toBeLessThan(0.34);
    // a user admitted at 30% stays admitted at 60% (growing a rollout never removes anyone)
    const wider = rules({ rolloutPercent: 60 });
    for (const id of ids.slice(0, 500)) {
      if (evaluateFlag(def, 'a.b', r, { userId: id }))
        expect(evaluateFlag(def, 'a.b', wider, { userId: id })).toBe(true);
    }
    expect(rolloutBucket('a.b', U1)).toBeGreaterThanOrEqual(0);
    expect(rolloutBucket('a.b', U1)).toBeLessThan(100);
  });

  it('partial rollouts are off for anonymous callers; 0% is off for everyone', () => {
    expect(evaluateFlag(def, 'a.b', rules({ rolloutPercent: 50 }), {})).toBe(false);
    expect(evaluateFlag(def, 'a.b', rules({ rolloutPercent: 0 }), { userId: U1 })).toBe(false);
  });
});

describe('flag registry', () => {
  it('every key is a valid flag key and every definition names an owner', () => {
    for (const name of FLAG_NAMES) {
      expect(FlagKey.safeParse(name).success, name).toBe(true);
      expect(FLAGS[name].owner.length, name).toBeGreaterThan(0);
    }
  });

  it('keys that are not registered are rejected, including prototype names', () => {
    expect(isFlagName('auth.google')).toBe(true);
    expect(isFlagName('nope.nothing')).toBe(false);
    expect(isFlagName('constructor')).toBe(false);
    expect(isFlagName('__proto__')).toBe(false);
  });

  it('every flag the code checks exists in the registry', () => {
    const root = join(import.meta.dirname, '..', '..');
    const files: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (entry === 'generated' || entry === 'node_modules') continue;
        if (statSync(full).isDirectory()) walk(full);
        else if (full.endsWith('.ts') && !full.endsWith('.test.ts')) files.push(full);
      }
    };
    walk(root);
    const used = new Set<string>();
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      for (const match of text.matchAll(/(?:requireFlag\([^,()]+,|isEnabled\()\s*'([^']+)'/g))
        used.add(match[1]!);
    }
    expect(used.size).toBeGreaterThan(0);
    for (const key of used)
      expect(isFlagName(key), `unregistered flag used in code: ${key}`).toBe(true);
  });
});
