import { expect, test } from '@playwright/test';

test.describe('Radar Escola CAT Interactive UI E2E', () => {
  test('mounts local Leaflet map, radiografia KPIs, and alphabetical list without CSP errors', async ({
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
    await expect(page.locator('#map.leaflet-container')).toBeVisible();
    await expect(page.locator('#map.map-offline-grid')).toBeVisible();
    await expect(page.locator('#filter-only-offer')).toBeChecked();
    await expect(page.locator('#centres-list .centre-card')).toHaveCount(7);
    await expect(page.locator('#radiografia-kpis .kpi-card').first()).toContainText('7');
    await expect(page.locator('#radiografia-kpis')).not.toContainText('%%');
    await expect(page.locator('#centres-list')).not.toContainText('Sense oferta inicial');
    await expect(page.locator('#guide-link')).toBeVisible();
    await expect(page.locator('#guide-card')).toBeVisible();
    await expect(page.locator('#guide-card')).toContainText('kvmv-ahh4');
    await expect(page.locator('#guide-card')).toContainText('99md-r3rq');
    await expect(page.locator('#guide-card')).toContainText('wjaf-jxmt');
    const workspaceBox = await page.locator('.workspace').boundingBox();
    const guideBox = await page.locator('#guide-card').boundingBox();
    expect(workspaceBox).not.toBeNull();
    expect(guideBox).not.toBeNull();
    expect((guideBox?.y ?? 0) > (workspaceBox?.y ?? 0)).toBe(true);
    await expect(page.locator('#centres-list .centre-card').first()).toContainText('Places preinscripció');
    await expect(page.locator('#centres-list .centre-card').first()).toContainText('Assignades');
    await expect(page.locator('#centres-list .centre-card').first()).toContainText('Lliures');
    const abreraCard = page.locator('#centres-list .centre-card', {
      hasText: 'Escola Francesc Platón i Sartí'
    });
    await expect(abreraCard).toContainText('Lliures per curs:');
    await expect(abreraCard).toContainText('I3: 3');
    await expect(abreraCard).toContainText('3r PRI: 15');
    await expect(page.locator('#map-status')).toContainText('7 de 7');
    await expect(page.locator('#map .leaflet-interactive')).toHaveCount(7);
    await expect(page.locator('#pagination-bar')).toBeHidden();
    expect(pageErrors).toEqual([]);
    expect(cspErrors).toEqual([]);
  });

  test('provides autocomplete suggestions and expands empty scoped searches across Catalunya', async ({
    page
  }) => {
    await page.goto('/');
    await page.locator('#filter-municipi').selectOption('08019');
    await page.locator('#filter-q').fill('eugeni dors');

    const expandBtn = page.locator('#empty-expand-btn');
    await expect(expandBtn).toBeVisible();
    await expect(page.locator('#search-suggestions')).toBeVisible();
    await expect(page.locator('#search-suggestions')).toContainText("Institut Eugeni d'Ors");

    await expandBtn.click();
    await expect(page.locator('#filter-municipi')).toHaveValue('');
    await expect(page.locator('#centres-list .centre-card')).toHaveCount(1);
    await expect(page.locator('#centres-list .centre-card h3')).toHaveText("Institut Eugeni d'Ors");
  });

  test('filters by municipality, district enablement, stage, search, onlyWithOffer toggle, and resets cleanly', async ({
    page
  }) => {
    await page.goto('/');
    await expect(page.locator('#centres-list .centre-card')).toHaveCount(7);

    await page.locator('#filter-only-offer').uncheck();
    await expect(page.locator('#centres-list .centre-card')).toHaveCount(8);
    await expect(page.locator('#centres-list')).toContainText('FP Núria');

    await page.locator('#filters-reset').click();
    await expect(page.locator('#filter-only-offer')).toBeChecked();
    await expect(page.locator('#centres-list .centre-card')).toHaveCount(7);

    await expect(page.locator('#filter-districte')).toBeDisabled();
    await page.locator('#filter-municipi').selectOption('08019');
    await expect(page.locator('#filter-districte')).toBeEnabled();
    await expect(page.locator('#filter-districte option')).toContainText(['Eixample', 'Nou Barris']);

    await page.locator('#filter-etapa').selectOption('i3');
    await expect(page.locator('#centres-list .centre-card')).toHaveCount(2);
    await expect(page.locator('#radiografia-kpis .kpi-card').first()).toContainText('2');
    const titles = await page.locator('#centres-list .centre-card h3').allTextContents();
    expect(titles).toEqual(['Amor de Dios', 'Sagrat Cor-Esclaves']);

    await page.locator('#filters-reset').click();
    await expect(page.locator('#centres-list .centre-card')).toHaveCount(7);
    await expect(page.locator('#filter-districte')).toBeDisabled();

    await page.locator('#filter-q').fill('administracio sanitaria');
    await expect(page.locator('#centres-list .centre-card')).toHaveCount(1);
    await expect(page.locator('#centres-list .centre-card h3')).toHaveText("Institut Eugeni d'Ors");

    await page.locator('#filters-reset').click();
    const eso1Chip = page.locator('#stage-chips button[data-stage="eso"][data-nivell="1"]');
    await eso1Chip.click();
    await expect(eso1Chip).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#filter-etapa')).toHaveValue('eso');
    await expect(page.locator('#radiografia-kpis')).not.toContainText('%%');

    await page.locator('#filters-reset').click();
    await expect(page.locator('#filter-nivell')).toBeDisabled();
    await page.locator('#filter-etapa').selectOption('primaria');
    await expect(page.locator('#filter-nivell')).toBeEnabled();
    await page.locator('#filter-nivell').selectOption('3');
    await expect(page.locator('#centres-list .centre-card')).toHaveCount(1);
    await expect(page.locator('#centres-list .centre-card h3')).toHaveText(
      'Escola Francesc Platón i Sartí'
    );
    await page.locator('#filter-nivell').selectOption('5');
    await expect(page.locator('#centres-list .centre-card')).toHaveCount(0);
  });

  test('opens accessible center detail modal and closes via Escape', async ({ page }) => {
    await page.goto('/');
    const card = page.locator('#centres-list .centre-card', { hasText: "Institut Eugeni d'Ors" });
    await card.getByRole('button', { name: 'Veure fitxa completa' }).click();

    const modal = page.locator('#centre-modal');
    await expect(modal).toBeVisible();
    await expect(modal).toContainText('08001443');
    await expect(modal).toContainText('Documentació i administració sanitària');
    await expect(modal).toContainText('Lliures');
    await expect(modal).toContainText('Vacants est.: 2');
    await expect(modal).toContainText('1r ESO (12 anys)');
    await expect(modal).toContainText('2a volta');
    const rowTexts = await modal.locator('tbody tr').allTextContents();
    expect(rowTexts.length).toBeGreaterThanOrEqual(2);
    expect(rowTexts[0]).toContain('1r ESO (12 anys)');
    expect(rowTexts[1]).toContain('Documentació i administració sanitària');

    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();
  });

  test('toggles bilingual CA/ES copy and light/dark theme', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ca');
    await expect(page.locator('#stage-chips')).toContainText('Primària (6–11 anys)');
    await expect(page.locator('#stage-chips')).toContainText('1r ESO (12 anys)');

    await page.locator('#lang-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(page.locator('#stage-chips')).toContainText('Primaria (6–11 años)');
    await expect(page.locator('#stage-chips')).toContainText('1.º ESO (12 años)');
    await expect(page.locator('#filters-heading')).toContainText('Filtra centros y oferta 2026/2027');
    await expect(page.locator('#guide-card')).toContainText('Qué hace Radar Escola CAT');
    await expect(page.locator('.site-footer')).toContainText('no se responsabiliza');
    await expect(page.locator('#report-error-link')).toHaveAttribute(
      'href',
      'https://github.com/20Luisma/radar-escola-cat/issues/new'
    );
    await expect(page.locator('#report-error-link')).toHaveText('¿Encontraste una errata?');

    await page.locator('#theme-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('#theme-toggle')).toHaveText('Claro');
  });
});
