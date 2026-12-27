import { expect, test } from '@playwright/test';

test.describe('Radar Escola CAT Bootstrap E2E', () => {
  test('renders accessible home page, live health status, and source disclaimer without CSP errors', async ({
    page
  }) => {
    const pageErrors: string[] = [];
    const cspErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && msg.text().toLowerCase().includes('content security policy')) {
        cspErrors.push(msg.text());
      }
    });

    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ca');
    await expect(page.getByRole('heading', { name: 'Radar Escola CAT', exact: true })).toBeVisible();
    await expect(page.locator('#health-status')).toContainText('Servei actiu (fixtures)');
    await expect(page.locator('.site-footer')).toContainText('no es responsabilitza');
    expect(pageErrors).toEqual([]);
    expect(cspErrors).toEqual([]);
  });

  test('returns 200 on /llms.txt and 404 on unknown route', async ({ request }) => {
    const llms = await request.get('/llms.txt');
    expect(llms.status()).toBe(200);
    expect(llms.headers()['content-type']).toContain('text/plain');

    const missing = await request.get('/ruta-inexistente');
    expect(missing.status()).toBe(404);
  });
});
