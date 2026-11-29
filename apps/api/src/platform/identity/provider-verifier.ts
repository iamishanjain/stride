export interface ProviderClaims {
  /** The provider's stable user id (`sub`). */
  readonly subject: string;
  readonly email: string | null;
  readonly emailVerified: boolean;
  /** The `nonce` claim exactly as the provider put it in the token. */
  readonly nonce: string | undefined;
  readonly name: string | undefined;
}

/**
 * Port for validating a Google or Apple ID token (signature against the provider's keys, issuer, audience, expiry).
 * Returns null for anything invalid; the caller decides what that means. Nonce matching happens in the auth service.
 */
export interface ProviderVerifier {
  verify(idToken: string): Promise<ProviderClaims | null>;
}
