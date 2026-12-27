import { expect, test } from '@playwright/test';

test.describe('Radar Escola CAT Launch Readiness E2E', () => {
  test('serves Open Graph PNG, favicon SVG, and social meta tags', async ({ page, request }) => {
    const ogRes = await request.get('/og-image.png');
    expect(ogRes.status()).toBe(200);
    expect(ogRes.headers()['content-type']).toContain('image/png');
    const ogBytes = await ogRes.body();
    expect(ogBytes.byteLength).toBeGreaterThan(15_000);

    const favRes = await request.get('/favicon.svg');
    expect(favRes.status()).toBe(200);
    expect(favRes.headers()['content-type']).toContain('image/svg+xml');

    await page.goto('/');
    await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', '/favicon.svg');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      'https://escola.creawebes.com/'
    );
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      'content',
      'https://escola.creawebes.com/og-image.png'
    );
    await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute('content', '1200');
    await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute('content', '630');
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
      'content',
      'summary_large_image'
    );
  });

  test('restores etapa and nivell filters from URL query parameters', async ({ page }) => {
    await page.goto('/?etapa=primaria&nivell=3');
    await expect(page.locator('#filter-etapa')).toHaveValue('primaria');
    await expect(page.locator('#filter-nivell')).toBeEnabled();
    await expect(page.locator('#filter-nivell')).toHaveValue('3');
    await expect(page.locator('#centres-list .centre-card')).toHaveCount(1);
    await expect(page.locator('#centres-list .centre-card h3')).toHaveText(
      'Escola Francesc Platón i Sartí'
    );
  });

  test('opens shared center modal in Spanish via ?centre=&lang= and clears URL on close', async ({
    page
  }) => {
    await page.goto('/?centre=08001443&lang=es');
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    const modal = page.locator('#centre-modal');
    await expect(modal).toBeVisible();
    await expect(page.locator('#modal-title')).toHaveText("Institut Eugeni d'Ors");

    const shareBtn = page.locator('#modal-share');
    await expect(shareBtn).toBeVisible();
    await expect(shareBtn).toHaveText('Copiar enlace');

    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();
    await expect(page).not.toHaveURL(/centre=/);
  });

  test('has no horizontal overflow or CSP errors on 375px mobile viewport', async ({ page }) => {
    const pageErrors: string[] = [];
    const cspErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && msg.text().toLowerCase().includes('content security policy')) {
        cspErrors.push(msg.text());
      }
    });

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/');
    await expect(page.locator('#centres-list .centre-card')).toHaveCount(7);
    const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
    expect(scrollWidth).toBeLessThanOrEqual(376);
    expect(pageErrors).toEqual([]);
    expect(cspErrors).toEqual([]);
  });
});
