import appleSignin from 'apple-signin-auth';
import type { ProviderClaims, ProviderVerifier } from './provider-verifier';

export class AppleVerifier implements ProviderVerifier {
  constructor(private readonly audiences: readonly string[]) {}

  async verify(idToken: string): Promise<ProviderClaims | null> {
    if (this.audiences.length === 0) return null;
    try {
      // Nonce is checked by the auth service (single-use, server-issued), not by the library.
      const claims = await appleSignin.verifyIdToken(idToken, { audience: [...this.audiences] });
      if (!claims.sub) return null;
      return {
        subject: claims.sub,
        email: (claims as { email?: string }).email ?? null,
        emailVerified: claims.email_verified === true || claims.email_verified === 'true',
        nonce: typeof claims.nonce === 'string' ? claims.nonce : undefined,
        name: undefined,
      };
    } catch {
      return null;
    }
  }
}
