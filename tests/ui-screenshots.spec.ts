import { expect, test } from '@playwright/test';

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
  await expect(page.getByText('No activities recorded yet')).toBeVisible();
  await page.screenshot({ path: `${dir}/${scheme}-activity-feed.png`, fullPage: true, animations: 'disabled' });

  await page.getByRole('tab', { name: 'Profile' }).click();
  await expect(page.getByText('Athlete profile')).toBeVisible();
  await page.screenshot({ path: `${dir}/${scheme}-athlete-profile.png`, fullPage: true, animations: 'disabled' });
});

test('captures live tracking for a run and a ride', async ({ page }) => {
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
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
});

test('captures the Share Studio templates', async ({ page }) => {
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  await page.goto('/?sharePreview=run');
  await expect(page.getByRole('button', { name: 'Share image' })).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${dir}/${scheme}-share-map.png`, animations: 'disabled' });
  for (const [name, label] of [['route', 'Route only'], ['stats', 'Stats card'], ['photo', 'My photo']] as const) {
    await page.getByRole('radio', { name: new RegExp(label) }).click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${dir}/${scheme}-share-${name}.png`, animations: 'disabled' });
  }
  await page.goto('/?sharePreview=ride');
  await expect(page.getByRole('button', { name: 'Share image' })).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${dir}/${scheme}-share-ride.png`, animations: 'disabled' });
  await page.goto('/?sharePreview=empty');
  await expect(page.getByText('no GPS route')).toBeVisible();
  await page.screenshot({ path: `${dir}/${scheme}-share-no-route.png`, animations: 'disabled' });
});
