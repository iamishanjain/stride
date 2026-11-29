/** Injected wherever "now" matters, so expiry and lockout logic is testable without sleeping. */
export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };
