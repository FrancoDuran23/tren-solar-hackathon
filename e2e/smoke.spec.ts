import { expect, test } from '@playwright/test';

/** Same anchors the scratch smoke walked. Ids live in the section components. */
const SECTIONS = ['que-es', 'como', 'criterios', 'workshops', 'jurado', 'faq', 'entrega'] as const;

test('landing renders one headline, the sections, and a closed entrega form', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(String(err)));

  const me = page.waitForResponse(
    (res) => res.url().includes('/api/me') && res.request().method() === 'GET',
  );
  await page.goto('/');
  expect((await me).ok()).toBe(true);

  await expect(page.locator('h1')).toHaveCount(1);

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);

  const viewportHeight = page.viewportSize()?.height ?? 800;
  for (const id of SECTIONS) {
    const section = page.locator(`#${id}`);
    await expect(section, `#${id}`).toHaveCount(1);
    await section.scrollIntoViewIfNeeded();
    const box = await section.boundingBox();
    expect(box, `#${id} box`).not.toBeNull();
    const visible = box!.y < viewportHeight && box!.y + box!.height > 0;
    expect(visible, `#${id} in viewport`).toBe(true);
  }

  // registration is "soon" and lumaUrl is null: date CTA, never an external signup link.
  // The nav copy is hidden behind the mobile menu; the closing CTA is the one on screen.
  const dateCtas = page.locator('a.cta.cta--date');
  await expect(dateCtas.first()).toBeAttached();
  await dateCtas.last().scrollIntoViewIfNeeded();
  await expect(dateCtas.last()).toBeVisible();
  await expect(page.locator('a.cta[href^="http"]')).toHaveCount(0);

  // toBeDisabled ignores <fieldset> itself. The attribute disables the controls inside it.
  expect(
    await page.locator('#entrega fieldset').evaluate((el: HTMLFieldSetElement) => el.disabled),
  ).toBe(true);
  await expect(page.locator('#f-proyecto')).toBeDisabled();
  await expect(page.locator('#entrega-locked')).toBeVisible();

  // Headless Chromium has no WebGPU; the foil falls back to CSS. That noise is expected.
  const unexpected = errors.filter((line) => !/webgpu|wgpu|gpu|vgpu|foil/i.test(line));
  expect(unexpected, unexpected.join('\n')).toEqual([]);
});

test('unconfigured auth rejects anonymous entrega and admin writes', async ({
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'one project is enough for the API');

  const me = await request.get('/api/me');
  expect(me.status()).toBe(200);
  const body = (await me.json()) as { configured: boolean; user: unknown };
  expect(body.configured).toBe(false);
  expect(body.user).toBeNull();

  // Auth runs before the closed-window 403. Without Google + Neon this is 401, not a saved row.
  expect((await request.post('/api/entrega', { data: {} })).status()).toBe(401);
  expect((await request.get('/api/entrega')).status()).toBe(401);

  expect((await request.post('/api/admin/ranking', { data: { entries: [] } })).status()).toBe(503);
  expect((await request.get('/api/auth/get-session')).status()).toBe(503);
});
