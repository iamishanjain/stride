import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  type KeyObject,
} from 'node:crypto';
import { SignJWT, exportPKCS8, generateKeyPair, jwtVerify, type JWTPayload } from 'jose';
import { z } from 'zod';
import type { ClientKind } from '@stride/contracts';

const ALG = 'ES256';
const ACCESS_TYP = 'at+jwt';
const CHALLENGE_TYP = 'stride-challenge+jwt';

export interface TokenServiceOptions {
  readonly privateKeyPem: string;
  readonly keyId: string;
  /** Retired public keys that may still verify tokens while a rotation completes. */
  readonly extraPublicKeys?: Readonly<Record<string, string>>;
  readonly issuer: string;
  readonly audience: string;
  readonly accessTtlSeconds: number;
  readonly challengeTtlSeconds: number;
}

const AccessClaims = z.object({
  sub: z.uuid(),
  sid: z.uuid(),
  cl: z.enum(['mobile', 'dashboard', 'admin']),
  amr: z.array(z.string()).max(4),
});

const ChallengeClaims = z.object({
  sub: z.uuid(),
  purpose: z.enum(['mfa_challenge', 'mfa_enroll']),
  cl: z.enum(['mobile', 'dashboard', 'admin']),
  amr: z.array(z.string()).max(4),
});

export interface AccessTokenClaims {
  readonly userId: string;
  readonly sessionId: string;
  readonly client: ClientKind;
  readonly amr: readonly string[];
}

export interface ChallengeClaimsResult {
  readonly userId: string;
  readonly purpose: 'mfa_challenge' | 'mfa_enroll';
  readonly client: ClientKind;
  readonly amr: readonly string[];
}

/** Generates a throw-away signing key. For development and tests only; production supplies JWT_PRIVATE_KEY. */
export async function generateSigningKeyPem(): Promise<string> {
  const { privateKey } = await generateKeyPair(ALG, { extractable: true });
  return exportPKCS8(privateKey);
}

/** Synchronous variant for the composition root. Same caveat: development and tests only. */
export function generateSigningKeyPemSync(): string {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  return privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
}

/**
 * Signs and verifies our two kinds of JWT:
 *  - access tokens (ES256, `typ: at+jwt`, short life): who you are, which session, which client, how you authenticated
 *  - MFA challenge tokens (a different `typ` and `aud`, so one can never be used as the other)
 * Verification pins the algorithm, issuer, audience and type; `alg: none`, HS256 key confusion and unknown `kid`s fail.
 * The user's role is deliberately NOT in the token: it is read from the database on every request.
 */
export class TokenService {
  private readonly signingKey: KeyObject;
  private readonly verifyKeys: ReadonlyMap<string, KeyObject>;

  constructor(private readonly options: TokenServiceOptions) {
    this.signingKey = createPrivateKey(options.privateKeyPem.replace(/\\n/g, '\n'));
    const keys = new Map<string, KeyObject>([[options.keyId, createPublicKey(this.signingKey)]]);
    for (const [kid, pem] of Object.entries(options.extraPublicKeys ?? {}))
      keys.set(kid, createPublicKey(pem));
    this.verifyKeys = keys;
  }

  get accessTtlSeconds(): number {
    return this.options.accessTtlSeconds;
  }

  get challengeTtlSeconds(): number {
    return this.options.challengeTtlSeconds;
  }

  signAccess(claims: AccessTokenClaims): Promise<string> {
    return new SignJWT({ sid: claims.sessionId, cl: claims.client, amr: [...claims.amr] })
      .setProtectedHeader({ alg: ALG, kid: this.options.keyId, typ: ACCESS_TYP })
      .setSubject(claims.userId)
      .setIssuer(this.options.issuer)
      .setAudience(this.options.audience)
      .setIssuedAt()
      .setExpirationTime(`${this.options.accessTtlSeconds}s`)
      .setJti(crypto.randomUUID())
      .sign(this.signingKey);
  }

  async verifyAccess(token: string): Promise<AccessTokenClaims | null> {
    const payload = await this.verify(token, ACCESS_TYP, this.options.audience);
    const parsed = payload && AccessClaims.safeParse(payload);
    if (!parsed?.success) return null;
    return {
      userId: parsed.data.sub,
      sessionId: parsed.data.sid,
      client: parsed.data.cl,
      amr: parsed.data.amr,
    };
  }

  signChallenge(claims: ChallengeClaimsResult): Promise<string> {
    return new SignJWT({ purpose: claims.purpose, cl: claims.client, amr: [...claims.amr] })
      .setProtectedHeader({ alg: ALG, kid: this.options.keyId, typ: CHALLENGE_TYP })
      .setSubject(claims.userId)
      .setIssuer(this.options.issuer)
      .setAudience(`${this.options.audience}:mfa`)
      .setIssuedAt()
      .setExpirationTime(`${this.options.challengeTtlSeconds}s`)
      .setJti(crypto.randomUUID())
      .sign(this.signingKey);
  }

  async verifyChallenge(token: string): Promise<ChallengeClaimsResult | null> {
    const payload = await this.verify(token, CHALLENGE_TYP, `${this.options.audience}:mfa`);
    const parsed = payload && ChallengeClaims.safeParse(payload);
    if (!parsed?.success) return null;
    return {
      userId: parsed.data.sub,
      purpose: parsed.data.purpose,
      client: parsed.data.cl,
      amr: parsed.data.amr,
    };
  }

  private async verify(token: string, typ: string, audience: string): Promise<JWTPayload | null> {
    try {
      const { payload } = await jwtVerify(
        token,
        // Resolve the key from the header's kid; an unknown kid throws and the token is rejected.
        (header) => {
          const key = header.kid === undefined ? undefined : this.verifyKeys.get(header.kid);
          if (!key) throw new Error('unknown key id');
          return key;
        },
        { algorithms: [ALG], issuer: this.options.issuer, audience, typ, clockTolerance: 5 },
      );
      return payload;
    } catch {
      return null;
    }
  }
}
