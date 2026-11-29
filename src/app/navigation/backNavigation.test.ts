import { getAppBackAction } from './backNavigation';

describe('getAppBackAction', () => {
  it('closes an activity before leaving its tab', () => {
    expect(getAppBackAction('Feed', true)).toBe('close-activity');
  });

  it('returns to Home from a secondary tab', () => {
    expect(getAppBackAction('Profile', false)).toBe('home');
  });

  it('allows the app to exit only from Home', () => {
    expect(getAppBackAction('Home', false)).toBe('exit');
  });
});
