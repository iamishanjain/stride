export type FlagKind = 'release' | 'ops' | 'permission';

export interface FlagDefinition {
  readonly description: string;
  /** release = gradual rollout of a feature; ops = kill switch; permission = who may use a capability. */
  readonly kind: FlagKind;
  /** The team or person who decides when to flip it and who removes it when it is no longer needed. */
  readonly owner: string;
  /** true: reported to clients by GET /v1/flags so the apps can show or hide UI. false: server-side only. */
  readonly exposeToClients: boolean;
  /** Used when no rules row exists. New features default to off. */
  readonly defaultEnabled: boolean;
}

/**
 * Every flag the system knows. A key that is not in this list cannot be checked in code (the type forbids it)
 * and is reported as off if it ever appears in the database. Add a flag here first, then use it.
 *
 * Removing a flag is part of finishing a feature: delete the entry, the checks and the database row.
 */
export const FLAGS = {
  // Phase 1: sign-in methods and account security
  'auth.google': {
    description: 'Sign in with Google',
    kind: 'release',
    owner: 'backend',
    exposeToClients: true,
    defaultEnabled: true,
  },
  'auth.apple': {
    description: 'Sign in with Apple',
    kind: 'release',
    owner: 'backend',
    exposeToClients: true,
    defaultEnabled: true,
  },
  'auth.password': {
    description: 'Email and password sign-in',
    kind: 'release',
    owner: 'backend',
    exposeToClients: true,
    defaultEnabled: true,
  },
  'auth.registration': {
    description: 'Creating new accounts (kill switch for sign-ups)',
    kind: 'ops',
    owner: 'backend',
    exposeToClients: true,
    defaultEnabled: true,
  },
  'auth.mfa': {
    description: 'Two-step verification enrolment and login for users',
    kind: 'release',
    owner: 'backend',
    exposeToClients: true,
    defaultEnabled: true,
  },
  'auth.admin_login': {
    description: 'Admin console sign-in',
    kind: 'ops',
    owner: 'security',
    exposeToClients: false,
    defaultEnabled: true,
  },
  'admin.flags': {
    description: 'Editing feature flags from the admin console',
    kind: 'permission',
    owner: 'security',
    exposeToClients: false,
    defaultEnabled: true,
  },

  // Later phases: declared now so the names are reserved and the apps can already ask. All off until built.
  'import.local_data': {
    description: 'Upload existing on-device activities after first sign-in',
    kind: 'release',
    owner: 'backend',
    exposeToClients: true,
    defaultEnabled: false,
  },
  'sync.activities': {
    description: 'Back up and sync activities to the server',
    kind: 'release',
    owner: 'backend',
    exposeToClients: true,
    defaultEnabled: false,
  },
  'social.profiles': {
    description: 'Public profiles and usernames',
    kind: 'release',
    owner: 'product',
    exposeToClients: true,
    defaultEnabled: false,
  },
  'social.feed': {
    description: 'See other people’s activities',
    kind: 'release',
    owner: 'product',
    exposeToClients: true,
    defaultEnabled: false,
  },
  'challenges.enabled': {
    description: 'Challenges between users',
    kind: 'release',
    owner: 'product',
    exposeToClients: true,
    defaultEnabled: false,
  },
  'dashboard.personal': {
    description: 'Personal web dashboard',
    kind: 'release',
    owner: 'product',
    exposeToClients: true,
    defaultEnabled: false,
  },
  'admin.dashboard': {
    description: 'Admin dashboard',
    kind: 'permission',
    owner: 'security',
    exposeToClients: false,
    defaultEnabled: false,
  },
} as const satisfies Record<string, FlagDefinition>;

export type FlagName = keyof typeof FLAGS;

export const FLAG_NAMES = Object.keys(FLAGS) as FlagName[];

export const isFlagName = (value: string): value is FlagName => Object.hasOwn(FLAGS, value);

export const definitionOf = (name: FlagName): FlagDefinition => FLAGS[name];
