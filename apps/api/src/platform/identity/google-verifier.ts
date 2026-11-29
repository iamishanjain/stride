import { OAuth2Client } from 'google-auth-library';
import type { ProviderClaims, ProviderVerifier } from './provider-verifier';

export class GoogleVerifier implements ProviderVerifier {
  private readonly client = new OAuth2Client();

  constructor(private readonly audiences: readonly string[]) {}

  async verify(idToken: string): Promise<ProviderClaims | null> {
    if (this.audiences.length === 0) return null; // not configured: nothing can be valid
    try {
      const ticket = await this.client.verifyIdToken({ idToken, audience: [...this.audiences] });
      const payload = ticket.getPayload();
      if (!payload?.sub) return null;
      return {
        subject: payload.sub,
        email: payload.email ?? null,
        emailVerified: payload.email_verified === true,
        nonce: typeof payload.nonce === 'string' ? payload.nonce : undefined,
        name: payload.name,
      };
    } catch {
      return null;
    }
  }
}
