import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => { await page.addInitScript(() => { (window as unknown as { __STRIDE_SKIP_ONBOARDING__: boolean }).__STRIDE_SKIP_ONBOARDING__ = true; }); });

// SHOT_DIR=screenshots/after SHOT_SCHEME=dark npm run screenshots
const dir = process.env.SHOT_DIR ?? 'screenshots';
const scheme = (process.env.SHOT_SCHEME ?? 'light') as 'light' | 'dark';

test('captures the main Stride screens', async ({ page }) => {
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.getByText('This week')).toBeVisible();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${dir}/${scheme}-home-dashboard.png`, fullPage: true, animations: 'disabled' });

  await page.getByRole('tab', { name: 'Map' }).click();
  await expect(page.getByText('No active route')).toBeVisible();
  await page.screenshot({ path: `${dir}/${scheme}-live-map.png`, fullPage: true, animations: 'disabled' });

  await page.getByRole('tab', { name: 'Record an activity' }).click();
  await expect(page.getByText('Start run')).toBeVisible();
  await page.screenshot({ path: `${dir}/${scheme}-run-tracking.png`, fullPage: true, animations: 'disabled' });

  await page.getByRole('radio', { name: /Ride/ }).click();
  await expect(page.getByText('Start ride')).toBeVisible();
  await page.screenshot({ path: `${dir}/${scheme}-ride-tracking.png`, fullPage: true, animations: 'disabled' });

  await page.getByRole('tab', { name: 'Feed' }).click();
  // On web the database never opens, so the feed stays in its loading state; on a device it shows the empty message.
  await expect(page.getByText(/No activities recorded yet|Loading…/)).toBeVisible();
  await page.screenshot({ path: `${dir}/${scheme}-activity-feed.png`, fullPage: true, animations: 'disabled' });

  await page.getByRole('tab', { name: 'Profile' }).click();
  await expect(page.getByText('Athlete profile')).toBeVisible();
  await page.screenshot({ path: `${dir}/${scheme}-athlete-profile.png`, fullPage: true, animations: 'disabled' });
});

test('captures live tracking for a run and a ride', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 26.9124, longitude: 75.7873, accuracy: 12 }, permissions: ['geolocation'], colorScheme: scheme, reducedMotion: 'reduce' });
  await context.addInitScript(() => { (window as unknown as { __STRIDE_SKIP_ONBOARDING__: boolean }).__STRIDE_SKIP_ONBOARDING__ = true; });
  const page = await context.newPage();
  await page.goto('/');
  await page.getByRole('tab', { name: 'Record an activity' }).click();
  await page.getByRole('button', { name: 'Start run' }).click();
  await expect(page.getByText('Get ready')).toBeVisible();
  await page.screenshot({ path: `${dir}/${scheme}-countdown.png`, animations: 'disabled' });
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible({ timeout: 10_000 });
  await page.screenshot({ path: `${dir}/${scheme}-live-run.png`, animations: 'disabled' });
  await page.getByRole('button', { name: 'Expand stats' }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${dir}/${scheme}-live-run-expanded.png`, animations: 'disabled' });
  await context.close();
});

test('captures the Share Studio templates, map styles and line options', async ({ page }) => {
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  await page.goto('/?sharePreview=run');
  await expect(page.getByRole('button', { name: 'Share image' })).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${dir}/${scheme}-share-map.png`, animations: 'disabled' });
  for (const [file, label] of [['map-card', 'Map card'], ['map-elevation', 'Elevation'], ['map-splits', 'Splits'], ['poster', 'Poster'], ['route', 'Route only'], ['stats', 'Stats card'], ['photo', 'My photo']] as const) {
    await page.getByRole('radio', { name: new RegExp(`^${label} template`) }).click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${dir}/${scheme}-share-${file}.png`, animations: 'disabled' });
  }
  // Every map style on the full-bleed map layout.
  await page.getByRole('radio', { name: /^Map template/ }).click();
  for (const style of ['Dark', 'Satellite', 'Hybrid', 'Terrain', 'Minimal', 'Orange']) {
    await page.getByRole('radio', { name: `${style} map` }).click({ force: true });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${dir}/${scheme}-share-style-${style.toLowerCase()}.png`, animations: 'disabled' });
  }
  // Neon line, flags and kilometre labels (needs the options panel).
  await page.getByRole('radio', { name: 'Light map' }).click();
  await page.getByRole('button', { name: 'Expand stats' }).click();
  await page.waitForTimeout(400);
  await page.getByText('Neon glow').click();
  await page.getByText('Flags', { exact: true }).click();
  await page.getByText('Km labels').click();
  await page.getByRole('button', { name: 'Collapse stats' }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${dir}/${scheme}-share-neon.png`, animations: 'disabled' });
  await page.goto('/?sharePreview=ride');
  await expect(page.getByRole('button', { name: 'Share image' })).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${dir}/${scheme}-share-ride.png`, animations: 'disabled' });
  await page.goto('/?sharePreview=empty');
  await expect(page.getByText('no GPS route')).toBeVisible();
  await page.screenshot({ path: `${dir}/${scheme}-share-no-route.png`, animations: 'disabled' });
});

test('map asks for location with an explanation before the OS prompt', async ({ page }) => {
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('tab', { name: 'Map' }).click();
  await expect(page.getByText('Find yourself on the map')).toBeVisible();
  await page.screenshot({ path: `${dir}/${scheme}-map-permission.png`, animations: 'disabled' });
});

test('map finds the user once location is granted', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    geolocation: { latitude: 26.9124, longitude: 75.7873, accuracy: 12 },
    permissions: ['geolocation'],
    colorScheme: scheme,
    reducedMotion: 'reduce',
  });
  await context.addInitScript(() => { (window as unknown as { __STRIDE_SKIP_ONBOARDING__: boolean }).__STRIDE_SKIP_ONBOARDING__ = true; });
  const page = await context.newPage();
  await page.goto('/');
  await page.getByRole('tab', { name: 'Map' }).click();
  await expect(page.getByText('Find yourself on the map')).toHaveCount(0);
  // The "Locating you" pill disappears as soon as the first fix lands.
  await expect(page.getByText('Locating you…')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByText('GPS strong')).toBeVisible({ timeout: 15_000 });
  await page.screenshot({ path: `${dir}/${scheme}-map-located.png`, animations: 'disabled' });
  await context.close();
});

test('captures the activity cards', async ({ page }) => {
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 1500 });
  await page.goto('/?cardsPreview=1');
  await expect(page.getByText('Morning Run').first()).toBeVisible();
  await expect(page.getByText('Your fastest km ever!')).toBeVisible();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${dir}/${scheme}-activity-cards.png`, animations: 'disabled' });
});

test('captures onboarding, settings, goals, the activity calendar and the finish summary', async ({ browser }) => {
  // Onboarding appears for a first launch (no skip flag).
  const fresh = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme, reducedMotion: 'reduce' });
  const first = await fresh.newPage();
  await first.goto('/');
  await expect(first.getByText('Track every run and ride')).toBeVisible({ timeout: 15_000 });
  await first.screenshot({ path: `${dir}/${scheme}-onboarding.png`, animations: 'disabled' });
  await first.getByRole('button', { name: 'Continue' }).click();
  await first.waitForTimeout(500);
  await first.screenshot({ path: `${dir}/${scheme}-onboarding-location.png`, animations: 'disabled' });
  await fresh.close();

  const context = await browser.newContext({ viewport: { width: 390, height: 1200 }, geolocation: { latitude: 26.9124, longitude: 75.7873, accuracy: 12 }, permissions: ['geolocation'], colorScheme: scheme, reducedMotion: 'reduce' });
  await context.addInitScript(() => { (window as unknown as { __STRIDE_SKIP_ONBOARDING__: boolean }).__STRIDE_SKIP_ONBOARDING__ = true; });
  const page = await context.newPage();
  await page.goto('/');
  await page.getByRole('tab', { name: 'Profile' }).click();
  await expect(page.getByText('Activity calendar')).toBeVisible();
  await page.screenshot({ path: `${dir}/${scheme}-profile-calendar.png`, animations: 'disabled' });
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Miles' }).click();
  await page.getByText('Distance', { exact: true }).first().click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${dir}/${scheme}-settings.png`, fullPage: true, animations: 'disabled' });
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('tab', { name: 'Home' }).click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${dir}/${scheme}-home-goal.png`, animations: 'disabled' });

  // The finish summary (web cannot save to the database, so it is shown through the development harness).
  await page.goto('/?summaryPreview=1');
  await expect(page.getByText('Nice work')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${dir}/${scheme}-post-activity.png`, animations: 'disabled' });
  await context.close();
});

test('captures the helmet check answers and the filtered feed', async ({ page }) => {
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  for (const kind of ['no-helmet', 'helmet', 'unclear', 'unavailable']) {
    await page.goto(`/?helmetPreview=${kind}`);
    await expect(page.getByRole('alert')).toBeVisible();
    await page.screenshot({ path: `${dir}/${scheme}-helmet-${kind}.png`, animations: 'disabled' });
  }
  // The feed asks the data layer for results: filtering by type goes out as a query, not a client-side filter.
  await page.setViewportSize({ width: 390, height: 1100 });
  await page.goto('/?cardsPreview=1');
  await expect(page.getByText('Morning Run').first()).toBeVisible();
  await page.getByText('Rides', { exact: true }).click();
  await expect(page.getByText('Evening Ride').first()).toBeVisible();
  await expect(page.getByText('Morning Run')).toHaveCount(0);
  await page.screenshot({ path: `${dir}/${scheme}-feed-filtered.png`, animations: 'disabled' });
});
