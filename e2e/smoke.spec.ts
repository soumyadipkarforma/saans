import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const IST_MS = 5.5 * 3_600_000;

// Open-Meteo answered locally: hourly IST times around "now", so the app's current-hour lookup always hits.
async function fakeOpenMeteo(page: Page) {
  await page.route('https://geocoding-api.open-meteo.com/**', (route) =>
    route.fulfill({
      json: {
        results: [
          { name: 'Delhi', latitude: 28.65, longitude: 77.23, country_code: 'IN', admin1: 'Delhi' },
        ],
      },
    }),
  );
  await page.route('https://air-quality-api.open-meteo.com/**', (route) => {
    const start = Math.floor((Date.now() + IST_MS) / 3_600_000) * 3_600_000 - 24 * 3_600_000;
    const time = Array.from({ length: 72 }, (_, h) =>
      new Date(start + h * 3_600_000).toISOString().slice(0, 16),
    );
    return route.fulfill({
      json: { hourly: { time, pm2_5: time.map(() => 150), pm10: time.map(() => 200) } },
    });
  });
}

test('typing a city shows a sourced AQI reading and a plan, with no accessibility violations', async ({
  page,
}) => {
  await fakeOpenMeteo(page);
  await page.goto('/');
  await page.getByLabel('Your message').fill('Delhi');
  await page.getByRole('button', { name: 'Send' }).click();

  await expect(page.getByRole('heading', { name: /Air in Delhi/ })).toBeVisible();
  await expect(page.getByText('CAMS via Open-Meteo').first()).toBeVisible();
  await expect(page.getByText('Very poor').first()).toBeVisible();
  await expect(page.getByText('Which part of Delhi do you live in?')).toBeVisible();

  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(violations).toEqual([]);
});
