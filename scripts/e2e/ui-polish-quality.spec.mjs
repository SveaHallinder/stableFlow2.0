/* global document */
import { expect, test } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { URL } from 'node:url';

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
const attemptsByPage = new WeakMap();

test.beforeEach(async ({ context, page, baseURL }) => {
  expect(['localhost', '127.0.0.1', '[::1]']).toContain(new URL(baseURL).hostname);
  const attempts = [];
  attemptsByPage.set(page, attempts);
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      || /\/(auth|rest|functions|storage|realtime)\/v1(?:\/|$)/.test(url.pathname)) {
      attempts.push({ method: route.request().method(), path: url.pathname });
      return route.abort('blockedbyclient');
    }
    return route.continue();
  });
  await context.routeWebSocket(/.*/, socket => socket.close());
});

test.afterEach(async ({ page }, testInfo) => {
  await writeFile(testInfo.outputPath('blocked-network.json'), JSON.stringify(attemptsByPage.get(page), null, 2));
  expect(attemptsByPage.get(page), 'UI polish QA must not attempt backend or external requests').toEqual([]);
});

for (const entry of [
  { route: '/feed', title: 'Flöde' },
  { route: '/calendar', title: 'Schema', section: 'Tävling' },
]) {
  test(`header search from ${entry.title} opens usable existing search`, async ({ page }) => {
    await page.goto(`${entry.route}?qaDemo=1`);
    await expect(page.getByText(entry.title, { exact: true }).first()).toBeVisible();
    if (entry.section) await page.getByRole('button', { name: entry.section, exact: true }).click();
    await page.getByRole('button', { name: 'Sök', exact: true }).click();
    const search = page.getByRole('textbox', { name: 'Sök i stallet', exact: true });
    await expect(search).toBeVisible();
    await search.fill('Saga');
    await expect(page.getByText('Saga', { exact: true }).first()).toBeVisible();
  });
}

test('new chat member search filters locally and clearing restores members', async ({ page }) => {
  await page.goto('/messages?qaDemo=1');
  await expect(page.getByRole('heading', { name: 'Chatt', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Ny chatt', exact: true }).click();
  const search = page.getByRole('textbox', { name: 'Sök medlem för ny chatt', exact: true });
  const member = page.getByRole('button', { name: 'Starta privat chatt med QA Medlem', exact: true });
  const otherMember = page.getByRole('button', { name: 'Starta privat chatt med QA Gruppmedlem', exact: true });
  await expect(search).toBeVisible();
  await expect(member).toBeVisible();
  await expect(otherMember).toBeVisible();
  await search.fill('QA Medlem');
  await expect(member).toBeVisible();
  await expect(otherMember).toHaveCount(0);
  await search.fill('Ingen träff');
  await expect(member).toHaveCount(0);
  await expect(otherMember).toHaveCount(0);
  await expect(page.getByText('Ingen medlem matchar sökningen. Prova ett annat namn.', { exact: true })).toBeVisible();
  await search.fill('');
  await expect(member).toBeVisible();
  await expect(otherMember).toBeVisible();
});

test('the stable switcher exposes the current stable when local selection changes', async ({ page }) => {
  await page.goto('/messages?qaDemo=1');
  await expect(page.getByText('Chatt', { exact: true }).first()).toBeVisible();
  const first = page.getByRole('button', { name: 'Byt till QA Stallet', exact: true });
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => {
    const element = document.querySelector('#root');
    const key = Object.keys(element).find(key => key.startsWith('__reactContainer$'));
    let provider;
    const visited = new Set();
    const visit = fiber => {
      if (!fiber || visited.has(fiber)) return;
      visited.add(fiber);
      if ((fiber.type?.name || fiber.type?.displayName) === 'AppDataProvider') provider = fiber;
      visit(fiber.child); visit(fiber.sibling);
    };
    visit(element[key].stateNode?.current || element[key]);
    if (!provider) throw new Error('UI polish qaDemo fixture is unavailable.');
    const hook = provider.memoizedState, state = hook.memoizedState;
    if (state.currentStableId !== 'qa-stable-main') throw new Error('Only synthetic qaDemo fixtures are allowed.');
    const stable = state.stables.find(item => item.id === state.currentStableId);
    const otherId = 'qa-stable-switcher';
    hook.queue.dispatch({ type: 'STATE_HYDRATE', payload: { ...state,
      currentStableId: otherId,
      stables: [...state.stables, { ...stable, id: otherId, name: 'QA Andra stallet' }],
      horses: [...state.horses, { ...state.horses[0], id: 'qa-switcher-horse', stableId: otherId }],
      assignments: [...state.assignments, { ...state.assignments[0], id: 'qa-switcher-assignment', stableId: otherId }],
      users: { ...state.users, [state.currentUserId]: { ...state.users[state.currentUserId],
        membership: [...state.users[state.currentUserId].membership, { stableId: otherId, role: 'admin', access: 'owner' }],
      } },
    } });
  });
  const second = page.getByRole('button', { name: 'Byt till QA Andra stallet', exact: true });
  await expect(first).toHaveAttribute('aria-pressed', 'false');
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('tab', { name: 'Schema', exact: true }).click();
  await page.getByRole('button', { name: 'Välj stall, QA Andra stallet' }).click();
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  // The existing qaDemo refresh intentionally restores its single-stable seed.
  // Render the alternate selection locally, then exercise the real return action.
  await first.click();
  await expect(page.getByRole('button', { name: 'Välj stall, QA Stallet' })).toBeVisible();
  await page.getByRole('tab', { name: 'Chatt', exact: true }).click();
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await expect(second).toHaveCount(0);
});

test('care events expose a reachable horse profile action on narrow mobile', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/calendar?qaDemo=1');
  await page.getByRole('button', { name: 'Vård', exact: true }).click();
  await expect(page.getByText('Årsvaccination', { exact: true })).toBeVisible();
  const profile = page.getByText('Öppna hästprofil →', { exact: true }).locator('..');
  await expect(profile).toHaveAttribute('role', 'button');
  const bounds = await profile.boundingBox();
  expect(bounds.width).toBeGreaterThanOrEqual(44);
  expect(bounds.height).toBeGreaterThanOrEqual(44);
  await profile.click();
  await expect(page).toHaveURL(/\/horses\//);
  await expect(page.getByText('Saga', { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Hästar', selected: true })).toBeVisible();
  await page.getByRole('button', { name: 'Tillbaka', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Schema', selected: true })).toBeVisible();
});

for (const width of [320, 390]) {
  test(`selected member weekdays remain readable at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/members/00000000-0000-4000-8000-000000000001?qaDemo=1');
    const day = page.getByRole('button', { name: 'Morgon, Mån', exact: true });
    const label = day.getByText('Mån', { exact: true });
    await expect(day).toHaveAttribute('aria-pressed', 'true');
    await expect(label).toHaveCSS('color', 'rgb(255, 255, 255)');
    const other = page.getByRole('button', { name: 'Morgon, Tis', exact: true });
    await expect(other).toHaveAttribute('aria-pressed', 'false');
    await expect(other.getByText('Tis', { exact: true })).toHaveCSS('color', 'rgb(90, 103, 122)');
    await day.scrollIntoViewIfNeeded();
    const bounds = await day.boundingBox();
    expect(bounds.height).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: testInfo.outputPath(`member-weekday-${width}.png`) });
  });
}

for (const width of [320, 393]) {
  test(`mobile login links have separate touch targets at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 852 });
    await page.goto('/login');
    for (const name of ['Glömt lösenord', 'integritetspolicy', 'Support']) {
      const link = page.getByRole('link', { name, exact: true });
      await expect(link).toBeVisible();
      const bounds = await link.boundingBox();
      expect(bounds.height).toBeGreaterThanOrEqual(44);
      expect(bounds.width).toBeGreaterThanOrEqual(44);
    }
    await expect(page.getByRole('button', { name: 'Logga in', exact: true }).last()).toHaveCSS('box-shadow', 'none');
  });

  test(`dark mode reaches account settings from the mobile menu at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 852 });
    await page.goto('/messages?qaDemo=1');
    await page.getByRole('button', { name: 'Öppna mer', exact: true }).click();
    const mode = page.getByRole('switch', { name: 'Mörkt läge' });
    await mode.click();
    await expect(mode).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('active-tab-capsule')).toHaveCount(0);
    await expect(page.getByTestId('mobile-tab-bar')).toHaveCSS('background-color', 'rgb(23, 32, 43)');
    await expect(page.getByTestId('mobile-tab-bar')).toHaveCSS('box-shadow', 'none');
    const account = page.getByRole('button', { name: /Kontoinställningar/ });
    if (width === 320) await account.scrollIntoViewIfNeeded();
    await expect(account).toBeInViewport({ ratio: 1 });
    await page.route('**/rest/v1/rpc/own_account_deletion_status', route => route.abort('failed'));
    await account.click();
    await expect(page.getByRole('heading', { name: 'Konto', exact: true })).toHaveCSS('color', 'rgb(241, 245, 249)');
  });

  test(`mobile headers and the five navigation slots stay aligned at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.route('https://opendata-download-metfcst.smhi.se/api/category/snow1g/version/1/geotype/point/**',
      route => route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' }, json: {} }));
    await page.goto('/?qaDemo=1');
    const heading = name => page.getByRole('heading', { name, exact: true });
    const tab = name => page.getByRole('tab', { name, exact: true });
    await expect(heading('Idag')).toBeVisible();
    const top = (await heading('Idag').boundingBox()).y;
    expect(top).toBeGreaterThanOrEqual(12);
    for (const name of ['Idag', 'Hästar', 'Schema', 'Flöde', 'Chatt']) {
      if (name !== 'Idag') await tab(name).click();
      await expect(heading(name)).toBeVisible();
      await expect(tab(name).locator('svg').first()).toBeVisible();
      const capsule = page.getByTestId('active-tab-capsule');
      const bar = await page.getByTestId('mobile-tab-bar').boundingBox();
      const slot = await tab(name).boundingBox();
      expect(bar.height).toBe(60);
      expect(slot.height).toBeGreaterThanOrEqual(44);
      expect(slot.width).toBeGreaterThanOrEqual(44);
      await expect(capsule).toHaveCount(0);
      expect(bar.x).toBe(0);
      expect(bar.width).toBe(width);
      expect(bar.y + bar.height).toBe(844);
      expect(slot.width).toBeCloseTo(width / 5, 0);
      await expect(tab(name).getByText(name, { exact: true })).toHaveCSS('color', 'rgb(33, 150, 243)');
      await expect.poll(async () => Math.abs((await heading(name).boundingBox()).y - top)).toBeLessThan(2);
    }
    const last = await tab('Chatt').boundingBox();
    await page.getByRole('button', { name: 'Öppna mer', exact: true }).click();
    await page.getByRole('button', { name: 'Min profil', exact: true }).click();
    await expect(heading('Min profil')).toBeVisible();
    await expect(page.getByTestId('active-tab-capsule')).toHaveCount(0);
    await expect.poll(async () => (await tab('Chatt').boundingBox()).x).toBeCloseTo(last.x, 0);
    await tab('Idag').click();
    await expect(heading('Idag')).toBeVisible();
  });

  test(`ride type fields fit the mobile panel at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/ride-types?qaDemo=1');
    const name = page.getByPlaceholder('Namn', { exact: true });
    await expect(name).toBeVisible();
    const field = await name.boundingBox();
    const description = await page.getByPlaceholder('Beskrivning (valfritt)').boundingBox();
    expect(field.x + field.width).toBeLessThan(width);
    expect(field.width).toBeCloseTo(description.width, 0);
    expect(field.y + field.height).toBeLessThan(description.y);
  });
}

test('paddock actions stay above the mobile navigation on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/paddocks?qaDemo=1');
  await page.getByRole('button', { name: 'Lägg till hage' }).click();
  await page.getByPlaceholder(/Ex. Hage 3/).fill('Testhage');
  await page.getByText('Spara', { exact: true }).click({ trial: true });
  await page.getByText('Avbryt', { exact: true }).click();
  await expect(page.getByText('Ny hage', { exact: true })).toBeHidden();
});
