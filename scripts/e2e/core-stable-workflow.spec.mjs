/* global document */
import { expect, test } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { URL } from 'node:url';

// These are synthetic qaDemo workflows, not database or delivery acceptance.
// Navigate through the UI after the one initial goto so demo state is not reset.
test.use({ viewport: { width: 390, height: 844 }, timezoneId: 'Europe/Stockholm', serviceWorkers: 'block' });
// The painted surface sits inside the larger mobile press target.
async function checkMobileAction(target, color) {
  const surface = target.getByTestId('action-surface');
  await expect(surface).toHaveCSS('background-color', color);
  const bounds = await target.boundingBox();
  const paint = await surface.boundingBox();
  expect(bounds.height).toBeGreaterThanOrEqual(44);
  expect(bounds.width).toBeGreaterThanOrEqual(44);
  expect(paint.height).toBeLessThan(bounds.height);
  expect(paint.height).toBeGreaterThanOrEqual(36);
}

const backendAttempts = new WeakMap();
const memberId = '00000000-0000-4000-8000-000000000002';
const visibleText = (page, value, exact = true) => page.getByText(value, { exact })
  .filter({ visible: true }).and(page.locator(':not([aria-hidden="true"] *)'));
const button = (page, name) => page.getByRole('button', { name, exact: true });

test.beforeEach(async ({ context, page, baseURL }) => {
  const base = new URL(baseURL);
  expect(['http:', 'https:']).toContain(base.protocol);
  expect(['localhost', '127.0.0.1', '[::1]']).toContain(base.hostname);
  const attempts = [];
  backendAttempts.set(page, attempts);
  page.setDefaultTimeout(10_000);
  await context.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    // Weather is optional and answered locally; never contact SMHI from this offline workflow.
    if (request.method() === 'GET' && url.hostname === 'opendata-download-metfcst.smhi.se'
      && url.pathname.startsWith('/api/category/snow1g/version/1/geotype/point/')) {
      return route.fulfill({ status: 503, contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' }, body: '{}' });
    }
    if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      || /\/(auth|rest|functions|storage|realtime)\/v1(?:\/|$)/.test(url.pathname)) {
      attempts.push({ method: request.method(), path: url.pathname });
      return route.abort('blockedbyclient');
    }
    return route.continue();
  });
  await context.routeWebSocket(/.*/, socket => {
    const url = new URL(socket.url());
    if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      || /\/realtime\/v1(?:\/|$)/.test(url.pathname)) {
      attempts.push({ method: 'WS', path: url.pathname });
    }
    socket.close();
  });
  await page.clock.setFixedTime(new Date('2026-10-07T06:00:00Z'));
});

async function screenshot(page, testInfo, name) {
  await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true });
}

test.afterEach(async ({ page }, testInfo) => {
  const attempts = backendAttempts.get(page);
  await writeFile(testInfo.outputPath('blocked-network.json'), JSON.stringify(attempts, null, 2));
  if (testInfo.status !== testInfo.expectedStatus) {
    await screenshot(page, testInfo, 'failure-context').catch(() => {});
  }
  expect(attempts, 'qaDemo must not attempt backend HTTP or WebSocket requests').toEqual([]);
});

// These are client-role checks, not actual account switches or RLS acceptance.
// Use the existing development reducer only for fixtures and supplementary ID
// assertions. UI operations use real controls; reload discards every fixture.
async function qaState(page, fixture = null) {
  return page.evaluate(fixture => {
    const element = document.querySelector('#root');
    const key = Object.keys(element).find(key => key.startsWith('__reactContainer$'));
    const visited = new Set();
    let provider;
    const visit = fiber => {
      if (!fiber || visited.has(fiber)) return;
      visited.add(fiber);
      if ((fiber.type?.name || fiber.type?.displayName) === 'AppDataProvider') provider = fiber;
      visit(fiber.child);
      visit(fiber.sibling);
    };
    visit(element[key].stateNode?.current || element[key]);
    if (!provider) throw new Error('qaDemo AppDataProvider is unavailable.');
    const hook = provider.memoizedState;
    const state = hook.memoizedState;
    if (state.currentStableId !== 'qa-stable-main') throw new Error('Only the synthetic qaDemo stable is allowed.');
    if (!fixture) return state;
    let payload = { ...state };
    const stableId = state.currentStableId;
    if (fixture === 'clear-checks') {
      payload.feedChecks = [];
    } else if (fixture === 'different-stable-location') {
      payload.stables = state.stables.map(stable =>
        stable.id === stableId ? { ...stable, location: 'Uppsala' } : stable);
    } else if (fixture === 'ride-tomorrow') {
      payload.plannedRides = [
        ...state.plannedRides,
        { ...state.plannedRides[0], id: 'qa-tomorrow', date: '2026-10-08', note: 'Framtida dressyrpass' },
      ];
    } else if (fixture === 'several-horses') {
      payload.horses = [
        ...['Freja', 'Molly', 'Lova'].map(name => ({ ...state.horses[0], name, id: name })),
        ...state.horses,
      ];
    } else if (fixture === 'owner') {
      const id = state.currentUserId;
      payload.users = { ...state.users, [id]: { ...state.users[id], membership: [
        { stableId, role: 'rider', access: 'view', riderRole: 'owner' },
      ] } };
    } else if (fixture === 'rider') {
      payload.currentUserId = '00000000-0000-4000-8000-000000000002';
    } else if (fixture === 'staff' || fixture === 'guest') {
      const id = `qa-core-${fixture}`;
      payload.currentUserId = id;
      payload.users = { ...state.users, [id]: {
        ...state.users[state.currentUserId], id,
        name: fixture === 'staff' ? 'QA Staff lokalt' : 'QA Gäst lokalt',
        horses: [], responsibilities: [], defaultPasses: [],
        membership: [{ stableId, role: fixture, access: fixture === 'staff' ? 'edit' : 'view', horseIds: [] }],
      } };
    } else {
      throw new Error(`Unknown qaDemo fixture: ${fixture}`);
    }
    hook.queue.dispatch({ type: 'STATE_HYDRATE', payload });
    return null;
  }, fixture);
}

async function boot(page) {
  await page.goto('/?qaDemo=1');
  await expect(page.getByRole('heading', { name: 'Dagen i stallet', exact: true })).toBeVisible();
  await qaState(page);
  await page.evaluate(() => { globalThis.__coreDocumentMarker = 'qaDemo-core-single-document'; });
}

async function sameDocument(page) {
  await expect.poll(() => page.evaluate(() => globalThis.__coreDocumentMarker))
    .toBe('qaDemo-core-single-document');
}

async function navigateTab(page, name) {
  const tab = page.getByRole('tab', { name, exact: true });
  if (await tab.count()) await tab.click();
  else await visibleText(page, name).first().click();
}

async function openHorse(page, section = 'Översikt') {
  await navigateTab(page, 'Hästar');
  await button(page, 'Öppna Saga').click();
  await expect(visibleText(page, 'Dagens status')).toBeVisible();
  if (section !== 'Översikt') await page.getByRole('tab', { name: section, exact: true }).click();
}

function careRow(page, title) {
  return visibleText(page, title, false)
    .locator('xpath=ancestor::div[.//*[@role="button" and contains(.,"Slutför vård")]][1]');
}

test('tomorrow’s own pass shows details and release but no completion', async ({ page }) => {
  await boot(page);
  await qaState(page, 'rider');
  await expect(button(page, 'Visa detaljer för Kvällsfodring')).toBeVisible();
  await expect(button(page, 'Markera Kvällsfodring klart')).toHaveCount(0);
  await button(page, 'Öppna mitt pass').click();
  await expect(visibleText(page, 'Du kan markera passet som klart på passdagen.')).toBeVisible();
  await visibleText(page, 'Öppna i schema').click();
  await expect(button(page, 'Släpp detta pass')).toBeVisible();
  await expect(button(page, 'Markera detta pass klart')).toHaveCount(0);
});

test('quick completion and notice resolution require a deliberate choice', async ({ page }) => {
  await boot(page);
  const mark = button(page, 'Öppna mitt pass').locator('..').getByRole('button', { name: 'Markera Morgonfodring klart' });
  const resolve = button(page, 'Markera Grinden till Vinterhagen är trög som löst');
  await expect(resolve).toHaveText('Löst');
  for (const action of [mark, resolve]) {
    const dialogs = [];
    page.once('dialog', async dialog => {
      dialogs.push(dialog.message());
      await dialog.dismiss();
    });
    await action.click();
    expect(dialogs[0]).toContain(action === mark ? 'Morgonfodring' : 'Grinden till Vinterhagen');
    await expect(action).toBeVisible();
    page.once('dialog', dialog => dialog.accept());
    await action.click();
    await expect(action).toHaveCount(0);
  }
});

test('mobile theme persists on reload and stays out of desktop', async ({ page }) => {
  await boot(page);
  const title = page.getByRole('heading', { name: 'Idag', exact: true });
  await button(page, 'Öppna mer').click();
  const toggle = page.getByRole('switch', { name: 'Mörkt läge' });
  await toggle.click();
  await expect(toggle).toBeChecked();
  await page.reload();
  await expect(title).toHaveCSS('color', 'rgb(241, 245, 249)');
  await page.setViewportSize({ width: 1366, height: 930 });
  await expect(title).toHaveCSS('color', 'rgb(20, 24, 31)');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(title).toHaveCSS('color', 'rgb(241, 245, 249)');
});

test('the main tabs keep the light palette and never use text heavier than medium', async ({ page }) => {
  await boot(page);
  await expect(page.getByRole('heading', { name: 'Idag', exact: true })).toHaveCSS('color', 'rgb(17, 24, 39)');
  for (const tab of ['Idag', 'Hästar', 'Schema', 'Flöde', 'Chatt']) {
    if (tab !== 'Idag') await navigateTab(page, tab);
    const heavy = await page.locator('body *:visible').evaluateAll(elements => elements
      .filter(el => Array.from(el.childNodes).some(node => node.nodeType === 3 && node.textContent.trim()))
      .filter(el => {
        const { fontWeight, fontFamily } = globalThis.getComputedStyle(el);
        return Number(fontWeight) > 500 || /bold/i.test(fontFamily);
      })
      .map(el => el.textContent));
    expect(heavy, tab).toEqual([]);
  }
});

test('registration starts with stable choice and preserves login fields with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/login');
  await expect(button(page, 'Logga in').first()).toHaveText('Logga in');
  await expect(button(page, 'Logga in').last()).toBeInViewport({ ratio: 1 });
  const email = page.getByRole('textbox', { name: 'E-post', exact: true });
  await expect(visibleText(page, 'E-post')).toBeVisible();
  await email.fill('test@example.test');
  await button(page, 'Skapa konto').first().click();
  await expect(email).toBeVisible();
  await expect(visibleText(page, 'Har du redan konto? Välj Logga in.')).toBeVisible();
  const stable = page.getByPlaceholder('T.ex. Soltorps Ridklubb');
  await expect(stable).toBeVisible();
  expect((await stable.boundingBox()).y).toBeLessThan((await email.boundingBox()).y);
  await button(page, 'Har inbjudningskod').click();
  await expect(page.getByPlaceholder('Kod från admin')).toBeVisible();
  await button(page, 'Logga in').first().click();
  await expect(email).toHaveValue('test@example.test');
  await expect(button(page, 'Logga in').last()).toBeDisabled();
});

test('the entire week fits at 393px and 320px with seven full touch targets', async ({ page }) => {
  await boot(page);
  await navigateTab(page, 'Schema');
  const hint = visibleText(page, 'Svep för fler dagar');
  const sunday = button(page, 'Visa 2026-10-11');
  await expect(sunday).toBeInViewport({ ratio: 1 });
  await expect(hint).toHaveCount(0);
  await page.setViewportSize({ width: 393, height: 852 });
  await expect(hint).toHaveCount(0);
  for (let day = 5; day <= 11; day++) {
    const date = button(page, `Visa 2026-10-${String(day).padStart(2, '0')}`);
    await expect(date).toBeInViewport({ ratio: 1 });
    const bounds = await date.boundingBox();
    expect(bounds.width).toBe(44);
    expect(bounds.height).toBe(56);
  }
  await page.setViewportSize({ width: 320, height: 640 });
  await expect(button(page, 'Visa 2026-10-07')).toBeInViewport({ ratio: 1 });
  await expect(sunday).toHaveCSS('width', '44px');
  await expect(sunday).toHaveCSS('height', '56px');
  await expect(hint).toHaveCount(0);
  await expect(button(page, 'Visa 2026-10-05')).toBeInViewport({ ratio: 1 });
  await expect(sunday).toBeInViewport({ ratio: 1 });
  await sunday.click();
  await button(page, 'Visa hela veckan').click();
  await expect(button(page, 'Visa 2026-10-05')).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(hint).toHaveCount(0);
});

test('profile shows matching places once, keeps distinct places and links to standard shifts', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await boot(page);
  await button(page, 'Öppna mer').click();
  await button(page, 'Min profil').click();
  await expect(visibleText(page, 'Stockholm')).toHaveCount(1);
  await qaState(page, 'different-stable-location');
  await expect(visibleText(page, 'QA Stallet (Uppsala) · Ägare')).toBeVisible();
  await expect(visibleText(page, 'Stockholm')).toBeVisible();
  await button(page, 'Välj passdagar').click();
  await expect(visibleText(page, 'Standardpass')).toBeInViewport();
  await expect(button(page, 'Morgon, Mån')).toBeInViewport();
});

test('shift arrows share a right edge and each time stays aligned with its icon', async ({ page }) => {
  await boot(page);
  await navigateTab(page, 'Schema');
  for (const width of [320, 390, 1366]) {
    await page.setViewportSize({ width, height: 844 });
    // Wait for the responsive tab bar to switch before measuring the remounted rows.
    const mobileTab = page.getByRole('tab', { name: 'Schema', exact: true });
    if (width >= 1024) await expect(mobileTab).toBeHidden();
    else await expect(mobileTab).toBeVisible();
    const edges = [];
    for (const [shift, time] of [['Morgonfodring', '07:00'], ['Lunchfodring', '12:00']]) {
      const title = page.getByRole('button', { name: new RegExp(`^Öppna ${shift} `) });
      const chevron = title.locator('> :last-child');
      await expect(chevron).toBeVisible();
      const arrow = await chevron.boundingBox();
      edges.push(arrow.x + arrow.width);
      const clock = title.locator('..').getByText(time, { exact: true });
      const text = await clock.boundingBox();
      const icon = await clock.locator('..').locator('> :first-child').boundingBox();
      expect(icon.x).toBeLessThan(text.x);
      expect(Math.abs(icon.y + icon.height / 2 - text.y - text.height / 2)).toBeLessThan(2);
    }
    expect(Math.abs(edges[0] - edges[1])).toBeLessThan(2);
  }
});

test('compact navigation leaves room for the first shift and all three horse checks', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await boot(page);
  await navigateTab(page, 'Schema');
  const top = (await page.getByRole('tab', { name: 'Schema', exact: true }).boundingBox()).y;
  const checkTarget = async target => {
    await expect(target).toBeInViewport({ ratio: 1 });
    const bounds = await target.boundingBox();
    expect(bounds.height).toBeGreaterThanOrEqual(44);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(top);
  };
  await checkTarget(button(page, 'Markera Morgonfodring klart'));
  await checkTarget(button(page, 'Ta Lunchfodring'));
  await openHorse(page);
  for (const name of ['Hö', 'Vatten', 'Kollad']) {
    await checkTarget(page.getByRole('checkbox', { name, exact: true }));
  }
});

test('the mobile week stays reachable while scrolling shifts and returning to today', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await boot(page);
  await navigateTab(page, 'Schema');
  await button(page, 'Visa hela veckan').click();
  const date = button(page, 'Visa 2026-10-07');
  await expect(button(page, 'Gå till idag')).toBeVisible();
  const before = await date.boundingBox();
  expect(before.height).toBe(56);
  const stable = await button(page, 'Välj stall, QA Stallet').boundingBox();
  expect(stable.height).toBeGreaterThanOrEqual(44);
  expect(before.y - stable.y - stable.height).toBeLessThanOrEqual(96);
  const filters = button(page, 'Planera');
  await expect(filters).toBeInViewport();
  await page.mouse.move(160, 400);
  await page.mouse.wheel(0, 500);
  await expect(filters).not.toBeInViewport();
  await expect(date).toBeInViewport({ ratio: 1 });
  expect((await date.boundingBox()).y).toBe(before.y);
  await button(page, 'Nästa vecka').click();
  await button(page, 'Gå till idag').click();
  await expect(date).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, 'Markera Morgonfodring klart')).toBeInViewport({ ratio: 1 });
});

test('open shifts fit above the bottom bar on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await boot(page);
  await navigateTab(page, 'Schema');
  await button(page, 'Filtrera pass').click();
  await button(page, 'Lediga').click();
  const claim = button(page, 'Ta Lunchfodring');
  await checkMobileAction(claim, 'rgb(33, 150, 243)');
  await expect(claim).toBeInViewport({ ratio: 1 });
  const bounds = await claim.boundingBox();
  expect(bounds.y + bounds.height).toBeLessThanOrEqual((await page.getByRole('tab', { name: 'Idag' }).boundingBox()).y);
});

test('the only planned meal is visible before expanding the full stable', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-07T15:00:00Z'));
  await page.setViewportSize({ width: 320, height: 640 });
  await boot(page);
  await qaState(page, 'several-horses');
  await expect(page.getByRole('heading', { name: 'Idag', exact: true })).toBeInViewport();
  await expect(visibleText(page, 'Dagen i stallet')).toBeInViewport();
  await expect(button(page, 'Markera Morgonfodring klart')).toHaveCount(1);
  await expect(visibleText(page, 'Mitt schema')).toBeInViewport();
  await expect(button(page, 'Öppna Lunchfodring 12:00')).toBeInViewport({ ratio: 1 });
  const openPass = button(page, 'Öppna mitt pass');
  const completePass = openPass.locator('..').getByRole('button', { name: 'Markera Morgonfodring klart' });
  await expect(completePass).toContainText('Pass klart');
  await checkMobileAction(completePass, 'rgb(33, 150, 243)');
  expect((await completePass.boundingBox()).width).toBeLessThanOrEqual(144);
  const tabBarTop = (await page.getByRole('tab', { name: 'Idag' }).boundingBox()).y;
  for (const action of [openPass, completePass]) {
    await expect(action).toBeInViewport({ ratio: 1 });
    const bounds = await action.boundingBox();
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(tabBarTop);
  }
  await expect(visibleText(page, 'Avprickat · 0/1 planerat mål')).toBeVisible();
  await checkMobileAction(button(page, 'Fodrat'), 'rgb(234, 240, 246)');
  await button(page, 'Öppna hästprofil för Saga').click();
  await expect(visibleText(page, 'Dagens status')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Hästar', selected: true })).toBeVisible();
  await button(page, 'Tillbaka').click();
  await expect(page.getByRole('tab', { name: 'Idag', selected: true })).toBeVisible();
  await expect(visibleText(page, 'Avprickat · 0/1 planerat mål')).toBeVisible();
  await button(page, 'Fodrat').click();
  await expect(visibleText(page, 'Avprickat · 1/1 planerat mål')).toBeVisible();
  await button(page, 'Visa alla 4 hästar').click();
  await expect(visibleText(page, 'Freja · Ingen plan satt')).toBeVisible();
  await expect(button(page, 'Avvikelse')).toHaveCount(4);
  await expect(visibleText(page, 'Saga – kvällsfoder')).toBeVisible();
});

test('missing lunch plan permits a deviation but no check on either screen', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-07T10:00:00Z'));
  await boot(page);
  await expect(visibleText(page, 'Inga planerade mål just nu')).toBeVisible();
  await expect(button(page, 'Fodrat')).toHaveCount(0);
  await button(page, 'Avvikelse').click();
  await page.getByPlaceholder(/Skriv en kort avvikelse/).fill('Väntar på plan');
  await visibleText(page, 'Spara avvikelse').click();
  await expect(visibleText(page, 'Avvikelse: Väntar på plan')).toBeVisible();
  const lunch = (await qaState(page)).feedChecks.find(check => check.slot === 'lunch');
  expect(lunch.deviationNote).toBe('Väntar på plan');
  expect(lunch.checkedAt).toBeFalsy();
  await openHorse(page, 'Foder');
  const slot = visibleText(page, 'Lunchfoder').locator('../..');
  await expect(slot.getByText('Ingen foderplan satt för lunchfoder.')).toBeVisible();
  await expect(slot.getByText('Markera klart')).toHaveCount(0);
  await expect(slot.getByText('Klart idag')).toHaveCount(0);
  await button(page, 'Öppna hästlistan').click();
  await expect(visibleText(page, '1/2 planerade mål idag')).toBeVisible();
  await expect(visibleText(page, '1 avvikelse')).toBeVisible();
});

test('Idag → claim and complete the same assignment → updated Today counts', async ({ page }, testInfo) => {
  await boot(page);
  const completedSummary = visibleText(page, 'Klara idag').locator('..');
  await expect(completedSummary.getByText('0 / 2', { exact: true })).toBeVisible();
  await button(page, 'Lediga pass').click();
  await expect(button(page, 'Filtrera pass')).toContainText('Lediga (1)');
  await button(page, 'Ta Lunchfodring').click();
  await expect(button(page, 'Filtrera pass')).toContainText('Lediga (0)');
  await button(page, 'Filtrera pass').click();
  await visibleText(page, 'Mina').click();
  await expect(button(page, 'Markera Lunchfodring klart')).toContainText('Pass klart');
  await checkMobileAction(button(page, 'Markera Morgonfodring klart'), 'rgb(33, 150, 243)');
  await checkMobileAction(button(page, 'Markera Lunchfodring klart'), 'rgb(234, 240, 246)');
  await expect(button(page, 'Släpp Lunchfodring')).not.toHaveCSS('background-color', 'rgb(33, 150, 243)');
  await button(page, 'Markera Lunchfodring klart').click();
  await expect(button(page, 'Markera Lunchfodring klart')).toHaveCount(0);
  await navigateTab(page, 'Idag');
  await expect(completedSummary.getByText('1 / 2', { exact: true })).toBeVisible();
  await expect(visibleText(page, 'Saknar ansvarig').locator('..').getByText('0', { exact: true })).toBeVisible();
  await expect(button(page, 'Lediga pass')).toContainText('Alla pass är bemannade');
  await screenshot(page, testInfo, 'assignment-completed-today');
  const state = await qaState(page);
  const pass = state.assignments.find(assignment => assignment.id === 'qa-assignment-open');
  expect(pass.status).toBe('completed');
  expect(pass.assigneeId).toBe(state.currentUserId);
  await sameDocument(page);
});

test('Admin feed plan → owner override → staff feed check → profile and paddock status', async ({ page }, testInfo) => {
  await boot(page);
  await qaState(page, 'clear-checks');
  await openHorse(page, 'Foder');
  const manage = button(page, 'Hantera morgonfoder');
  await expect(manage).toHaveAttribute('aria-expanded', 'false');
  await expect(visibleText(page, 'Ändra stallplan')).toHaveCount(0);
  await manage.click();
  await expect(manage).toHaveAttribute('aria-expanded', 'true');
  await visibleText(page, 'Ändra stallplan').first().click();
  await page.getByPlaceholder('Titel, t.ex. Morgonfoder').fill('Offline stallplan');
  await page.getByPlaceholder('Mängd, t.ex. 2 kg hösilage').fill('Lokalt QA-prov');
  await visibleText(page, 'Spara').click();
  await expect(visibleText(page, 'Offline stallplan')).toBeVisible();
  await qaState(page, 'owner');
  await visibleText(page, 'Lägg till hästplan').first().click();
  await page.getByPlaceholder('Titel, t.ex. Morgonfoder').fill('Offline hästplan');
  await page.getByPlaceholder('Mängd, t.ex. 2 kg hösilage').fill('Lokalt QA-prov');
  await visibleText(page, 'Spara').click();
  await expect(visibleText(page, 'Offline hästplan')).toBeVisible();
  await qaState(page, 'staff');
  await button(page, 'Tillbaka').click();
  await navigateTab(page, 'Idag');
  await expect(visibleText(page, 'Saga · Offline hästplan')).toBeVisible();
  await button(page, 'Fodrat').first().click();
  await expect(button(page, 'Klart')).toBeVisible();
  await button(page, 'Avvikelse').click();
  await page.getByPlaceholder(/Skriv en kort avvikelse/).fill('Offline foderanteckning');
  await visibleText(page, 'Spara avvikelse').click();
  await openHorse(page, 'Foder');
  await expect(visibleText(page, /Offline foderanteckning/, false).first()).toBeVisible();
  await page.getByRole('tab', { name: 'Översikt', exact: true }).click();
  await button(page, 'Dag: Inne').click();
  await expect(button(page, 'Dag: Inne')).toHaveAttribute('aria-pressed', 'true');
  await screenshot(page, testInfo, 'staff-profile-feed-and-status');
  await button(page, 'Öppna hästlistan').click();
  await button(page, 'Öppna hagar').click();
  await expect(button(page, 'Saga, dag: Inne')).toHaveAttribute('aria-pressed', 'true');
  const outside = button(page, 'Saga, dag: Ute');
  await expect(outside).toBeVisible();
  expect((await outside.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await outside.click();
  await expect(button(page, 'Saga, dag: Ute')).toHaveAttribute('aria-pressed', 'true');
  await screenshot(page, testInfo, 'paddock-status-updated');
  await button(page, 'Tillbaka').click();
  await button(page, 'Öppna Saga').click();
  await expect(button(page, 'Dag: Ute')).toHaveAttribute('aria-pressed', 'true');
  await screenshot(page, testInfo, 'profile-reflects-paddock-status');
  const state = await qaState(page);
  expect(state.feedChecks.find(check => check.deviationNote === 'Offline foderanteckning').checkedByUserId)
    .toBe('qa-core-staff');
  await sameDocument(page);
});

test('Owner plans a ride → linked rider completes it → visible linked horse history', async ({ page }, testInfo) => {
  await boot(page);
  await qaState(page, 'owner');
  await openHorse(page, 'Ridning');
  await visibleText(page, 'Planera ridpass').click();
  await page.getByPlaceholder('Datum (YYYY-MM-DD)').fill('2026-10-07');
  await page.getByPlaceholder('Tid (HH:MM, frivillig)').fill('09:30');
  await page.getByPlaceholder('Notering (frivillig)').fill('Offline planerat ridprov');
  await visibleText(page, 'Lägg till').click();
  await expect(visibleText(page, /Offline planerat ridprov/, false)).toBeVisible();
  await screenshot(page, testInfo, 'owner-new-planned-ride');
  await qaState(page, 'rider');
  await visibleText(page, 'Slutför ridpass').first().click();
  await page.getByPlaceholder('Längd, t.ex. 45 min').fill('27 min');
  await page.getByPlaceholder('Notering', { exact: true }).fill('Offline slutfört ridprov');
  await button(page, 'Logga ridpass klart').click();
  await expect(visibleText(page, /27 min.*Offline slutfört ridprov/, false)).toBeVisible();
  await screenshot(page, testInfo, 'rider-completed-ride-history');
  const state = await qaState(page);
  const logs = state.rideLogs.filter(log => log.note === 'Offline slutfört ridprov');
  expect(logs).toHaveLength(1);
  expect(logs[0].createdByUserId).toBe(memberId);
  const plan = state.plannedRides.find(ride => ride.note === 'Offline planerat ridprov');
  expect(plan.status).toBe('done');
  expect(plan.completedRideLogId).toBe(logs[0].id);
  await sameDocument(page);
});

test('Desktop contact → horse care → calendar → completed profile and calendar history', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await boot(page);
  // Desktop uses the sidebar for secondary destinations (Mer is mobile-only).
  await button(page, 'Kontakter').click();
  await button(page, 'Lägg till kontakt').click();
  await visibleText(page, 'Veterinär').first().click();
  await page.getByRole('textbox', { name: 'Namn', exact: true }).fill('QA Kontakt lokalt');
  await visibleText(page, 'Spara kontakt').click();
  await expect(visibleText(page, 'QA Kontakt lokalt')).toBeVisible();
  await button(page, 'Tillbaka').click();
  await openHorse(page, 'Vård');
  await visibleText(page, 'Lägg till vårdhändelse').click();
  await page.getByPlaceholder('Titel, t.ex. Skoning').fill('Offline vårdprov');
  await page.getByPlaceholder('Datum (YYYY-MM-DD)').fill('2026-10-07');
  await page.getByPlaceholder('Tid (HH:MM, frivillig)').fill('15:00');
  await button(page, 'QA Kontakt lokalt').click();
  await visibleText(page, 'Skapa vårdhändelse').click();
  await expect(visibleText(page, /Offline vårdprov/, false)).toBeVisible();
  await button(page, 'Tillbaka').click();
  await navigateTab(page, 'Schema');
  await visibleText(page, 'Vård').click();
  await expect(visibleText(page, 'Offline vårdprov')).toBeVisible();
  await expect(visibleText(page, /Saga · QA Kontakt lokalt/, false)).toBeVisible();
  await screenshot(page, testInfo, 'care-event-calendar-planned');
  const card = visibleText(page, 'Offline vårdprov').locator('xpath=..');
  await card.getByText('Öppna hästprofil →', { exact: true }).click();
  await page.getByRole('tab', { name: 'Vård', exact: true }).click();
  await careRow(page, 'Offline vårdprov').getByRole('button', { name: /Slutför vård/ }).click();
  await page.getByPlaceholder(/Notering, t.ex. nya skor/).fill('Offline vårdlogg klar');
  await button(page, 'Spara vårdlogg').click();
  await expect(visibleText(page, /Offline vårdlogg klar/, false)).toBeVisible();
  await screenshot(page, testInfo, 'horse-care-history');
  await button(page, 'Tillbaka').click();
  await expect(page.getByRole('heading', { name: 'Schema', exact: true })).toBeVisible();
  await expect(page.getByText('Offline vårdprov', { exact: true }).first()).toBeVisible();
  await expect(
    page.getByText('Kommande vård', { exact: true }).locator('xpath=..')
      .getByText('Offline vårdprov', { exact: true }),
  ).toHaveCount(0);
  await screenshot(page, testInfo, 'care-event-calendar-history');
  await sameDocument(page);
});

test('Unlinked guest reads Today, schedule, horse, paddock and Feed with writes gated', async ({ page }, testInfo) => {
  await boot(page);
  await qaState(page, 'guest');
  await button(page, 'Häststatus & ansvar').click();
  await expect(visibleText(page, 'Läsbar stallstatus')).toBeVisible();
  await expect(button(page, 'Fodrat')).toHaveCount(0);
  await expect(button(page, 'Avvikelse')).toHaveCount(0);
  await expect(button(page, 'Markera Grinden till Vinterhagen är trög som löst')).toHaveCount(0);
  await screenshot(page, testInfo, 'guest-today');
  await navigateTab(page, 'Schema');
  await expect(button(page, 'Ta Lunchfodring')).toHaveCount(0);
  await expect(button(page, 'Nytt pass')).toHaveCount(0);
  await expect(button(page, 'Markera Morgonfodring klart')).toHaveCount(0);
  await openHorse(page);
  await expect(button(page, 'Dag: Inne')).toBeDisabled();
  await expect(page.getByRole('checkbox', { name: 'Hö', exact: true })).toBeDisabled();
  await page.getByRole('tab', { name: 'Foder', exact: true }).click();
  await expect(visibleText(page, 'Avvikelse')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Ridning', exact: true }).click();
  await expect(visibleText(page, 'Planera ridpass')).toHaveCount(0);
  await expect(visibleText(page, 'Slutför ridpass')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Vård', exact: true }).click();
  await expect(visibleText(page, 'Lägg till vårdhändelse')).toHaveCount(0);
  await screenshot(page, testInfo, 'guest-horse-read-only');
  await button(page, 'Öppna hästlistan').click();
  await button(page, 'Öppna hagar').click();
  await expect(button(page, 'Saga, dag: Inne')).toBeDisabled();
  await expect(visibleText(page, 'Lägg till hage')).toHaveCount(0);
  await screenshot(page, testInfo, 'guest-paddock-read-only');
  await button(page, 'Tillbaka').click();
  await navigateTab(page, 'Flöde');
  await expect(page.getByPlaceholder('Vad behöver alla veta idag?')).toHaveCount(0);
  await expect(button(page, 'Publicera inlägg')).toHaveCount(0);
  await expect(button(page, 'Gilla inlägg')).toBeDisabled();
  await screenshot(page, testInfo, 'guest-feed-read-only');
  await sameDocument(page);
});

test('calendar completion links one log to the plan and the horse cannot finish it twice', async ({ page }) => {
  await boot(page);
  await navigateTab(page, 'Schema');
  await button(page, 'Ridning').click();
  await button(page, 'Slutför ridpass Saga · Dressyr Idag · 18:00').click();
  await page.getByPlaceholder('45 min / 8 km').fill('45 min');
  await visibleText(page, 'Spara').click();
  await expect(visibleText(page, 'Längd: 45 min')).toBeVisible();
  await openHorse(page, 'Ridning');
  await expect(visibleText(page, 'Slutför ridpass')).toHaveCount(0);
  await expect(visibleText(page, /45 min · Lugnt dressyrpass/, false)).toBeVisible();
  const { rideLogs, plannedRides } = await qaState(page);
  expect(rideLogs).toHaveLength(1);
  expect(plannedRides[0]).toMatchObject({ status: 'done', completedRideLogId: rideLogs[0].id });
});

test('standalone riding requires a deliberate choice for a matching plan and rejects tomorrow', async ({ page }) => {
  await boot(page);
  await navigateTab(page, 'Schema');
  await qaState(page, 'ride-tomorrow');
  await button(page, 'Ridning').click();
  await expect(page.getByRole('button', { name: /Slutför ridpass Saga/ })).toHaveCount(1);
  await button(page, 'Registrera').click();
  await expect(visibleText(page, 'Är det ett planerat pass?')).toBeVisible();
  const date = page.getByRole('textbox', { name: 'Ridlogg: datum' });
  await date.fill('2026-10-08');
  await expect(visibleText(page, 'Är det ett planerat pass?')).toHaveCount(0);
  await visibleText(page, 'Spara').click();
  await expect(page.getByRole('alert').filter({ hasText: /framtida pass/ }).first()).toBeVisible();
  expect((await qaState(page)).rideLogs).toHaveLength(0);
  await date.fill('2026-10-07');
  await button(page, 'Registrera ett annat pass').click();
  await visibleText(page, 'Spara').click();
  await expect(visibleText(page, 'Ridpass registrerat.')).toBeVisible();
  expect((await qaState(page)).plannedRides[0].status).toBe('planned');
});

test('search opens the contact, active warning and vaccination with future completion hidden', async ({ page }) => {
  for (const term of ['Per Hovslagare', 'Grinden', 'Årsvaccination']) {
    await boot(page);
    await button(page, 'Sök').click();
    await page.getByRole('textbox', { name: 'Sök i stallet', exact: true }).fill(term);
    await visibleText(page, term, false).first().click();
    if (term === 'Per Hovslagare') {
      await expect(page.getByRole('textbox', { name: 'Sök kontakt' })).toHaveValue(term);
      await expect(visibleText(page, '070-222 33 44')).toBeVisible();
    } else if (term === 'Grinden') {
      await expect(button(page, 'Markera Grinden till Vinterhagen är trög som löst')).toBeVisible();
    } else {
      await expect(visibleText(page, 'Kan slutföras från 8 okt.')).toBeVisible();
      await expect(visibleText(page, 'Slutför vård')).toHaveCount(0);
    }
  }
});

test('mobile feed keeps both filters on one row and resets them independently', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await boot(page);
  await navigateTab(page, 'Flöde');
  const groups = button(page, 'Grupper');
  await expect(groups).toHaveAttribute('aria-expanded', 'false');
  const row = await groups.boundingBox();
  for (const name of ['Alla', 'Mitt stall', 'Min häst', 'Gården']) {
    const filter = button(page, name);
    await expect(filter).toBeInViewport({ ratio: 1 });
    const bounds = await filter.boundingBox();
    expect(bounds.y).toBe(row.y);
    expect(bounds.height).toBeGreaterThanOrEqual(44);
  }
  await button(page, 'Min häst').click();
  await groups.click();
  await button(page, 'Haggruppen').click();
  const selectedGroup = button(page, 'Grupper, Haggruppen');
  await expect(selectedGroup).toHaveAttribute('aria-expanded', 'false');
  for (const width of [408, 390, 384, 360, 350, 320]) {
    await page.setViewportSize({ width, height: 640 });
    const label = selectedGroup.getByText('Haggruppen', { exact: true });
    await expect(label).toBeInViewport({ ratio: 1 });
    expect(await label.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    let right = 0;
    for (const name of ['Alla', 'Mitt stall', 'Min häst', 'Gården', 'Grupper, Haggruppen']) {
      const filter = button(page, name);
      await expect(filter).toBeInViewport({ ratio: 1 });
      const bounds = await filter.boundingBox();
      expect(bounds.x - right).toBeGreaterThanOrEqual(8);
      right = bounds.x + bounds.width;
    }
  }
  await navigateTab(page, 'Idag');
  await navigateTab(page, 'Flöde');
  await expect(button(page, 'Min häst')).toHaveAttribute('aria-pressed', 'true');
  await expect(selectedGroup).toBeVisible();
  await expect(visibleText(page, 'Inga inlägg för valt filter')).toBeVisible();
  await button(page, 'Alla').click();
  await expect(visibleText(page, 'Saga gick fint i ridhuset idag.')).toBeVisible();
  await selectedGroup.click();
  await button(page, 'Alla grupper').click();
  await expect(groups).toBeVisible();
});

test('horse and group filters preselect tags and disclose stable visibility before posting', async ({ page }) => {
  await boot(page);
  await navigateTab(page, 'Flöde');
  for (const filter of ['Min häst', 'Haggruppen']) {
    if (filter === 'Haggruppen') await button(page, 'Grupper').click();
    await button(page, filter).click();
    await button(page, 'Skriv nytt inlägg').click();
    const tag = filter === 'Min häst' ? 'Saga' : filter;
    await expect(visibleText(page, 'Taggar · ' + tag)).toBeVisible();
    await expect(visibleText(page, /Alla i QA Stallet kan läsa inlägget/, false)).toBeVisible();
    await page.getByPlaceholder('Vad behöver alla veta idag?').fill('Test för ' + tag);
    await button(page, 'Publicera inlägg').click();
    await expect(visibleText(page, 'Test för ' + tag)).toBeVisible();
    const post = (await qaState(page)).posts.find(item => item.content === 'Test för ' + tag);
    expect(post.groupIds).toContain('stable:qa-stable-main');
    expect(post.groupIds).toHaveLength(2);
    await visibleText(page, 'Alla').first().click();
  }
});

test('arena closure shows the conflict, but the end boundary remains bookable', async ({ page }) => {
  await boot(page);
  await navigateTab(page, 'Schema');
  await button(page, 'Ridhus').click();
  await visibleText(page, 'Stängt').click();
  await page.getByRole('textbox', { name: 'Stängt från' }).fill('15:00');
  await page.getByRole('textbox', { name: 'Öppnar' }).fill('16:00');
  await visibleText(page, 'Spara').click();
  await expect(visibleText(page, 'Stängt 15:00–16:00')).toBeVisible();
  await button(page, 'Ny bokning').click();
  const start = page.getByRole('textbox', { name: 'Ridhusbokning: starttid' });
  await start.fill('15:30');
  await page.getByRole('textbox', { name: 'Ridhusbokning: sluttid' }).fill('16:30');
  await page.getByPlaceholder('Dressyrträning').fill('Longering');
  await expect(visibleText(page, /Ridhuset är stängt/, false)).toBeVisible();
  await start.fill('16:00');
  await visibleText(page, 'Skapa').click();
  await expect(button(page, 'Avboka Longering')).toBeVisible();
});

test('both paddock day controls fit at 320px and switch the displayed date', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await boot(page);
  await button(page, 'Hagar').click();
  for (const name of ['Nästa dag', 'Föregående dag']) {
    const control = button(page, name);
    await expect(control).toBeInViewport({ ratio: 1 });
    const bounds = await control.boundingBox();
    expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44);
    await control.click();
    await expect(visibleText(page, name === 'Nästa dag' ? '8 okt' : '7 okt')).toBeVisible();
  }
});

test('Back returns to the originating tab through profile, members and invitation', async ({ page }) => {
  await boot(page);
  await navigateTab(page, 'Chatt');
  await button(page, 'Öppna mer').click();
  await button(page, 'Min profil').click();
  await button(page, 'Öppna medlemmar').click();
  const search = page.getByRole('textbox', { name: 'Sök medlemmar' });
  await search.fill('Medryttare');
  await expect(button(page, 'Öppna profil för QA Medlem')).toBeVisible();
  await button(page, 'Bjud in medlem').click();
  await expect(page.getByRole('heading', { name: 'Bjud in medlem' })).toBeVisible();
  await button(page, 'Tillbaka').click();
  await expect(search).toHaveValue('Medryttare');
  await button(page, 'Tillbaka').click();
  await expect(page.getByRole('heading', { name: 'Min profil' })).toBeVisible();
  await button(page, 'Tillbaka').click();
  await expect(page.getByRole('heading', { name: 'Chatt' })).toBeVisible();
});

test('horse status shows the selected position without changing the night setting', async ({ page }) => {
  await boot(page);
  await openHorse(page);
  const outside = button(page, 'Dag: Ute');
  const inside = button(page, 'Dag: Inne');
  await expect(outside).toHaveAttribute('aria-pressed', 'true');
  await expect(outside.getByTestId('selected-surface')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await inside.click();
  await expect(inside).toHaveAttribute('aria-pressed', 'true');
  await expect(inside.getByTestId('selected-surface')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(outside.getByTestId('selected-surface')).toHaveCount(0);
  await expect(outside).toHaveAttribute('aria-pressed', 'false');
  await expect(button(page, 'Natt: Inne')).toHaveAttribute('aria-pressed', 'true');
});

test('horse details keep the horse tab and filter, with a working Idag shortcut', async ({ page }) => {
  await boot(page);
  await navigateTab(page, 'Hästar');
  const search = page.getByRole('textbox', { name: 'Sök häst efter namn' });
  await search.fill('Saga');
  for (const target of ['Tillbaka', 'Hästar', 'Idag']) {
    await button(page, 'Öppna Saga').click();
    await expect(visibleText(page, 'Dagens status')).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Hästar', selected: true })).toBeVisible();
    if (target === 'Tillbaka') await button(page, target).click();
    else await navigateTab(page, target);
    if (target !== 'Idag') await expect(search).toHaveValue('Saga');
  }
  await expect(page.getByRole('heading', { name: 'Idag', exact: true })).toBeVisible();
});

test('unread badge clears when a conversation is read on mobile and desktop', async ({ page }) => {
  for (const width of [390, 1366]) {
    await page.setViewportSize({ width, height: 844 });
    await boot(page);
    const chat = page.getByRole(width === 390 ? 'tab' : 'button', { name: 'Chatt', exact: true });
    await expect(chat).toContainText('1');
    await chat.click();
    await page.getByRole('button', { name: /^Öppna konversation med QA Medlem/ }).click();
    await expect(visibleText(page, 'Kan du ta kvällspasset imorgon?')).toBeInViewport();
    await expect.poll(async () => (await qaState(page)).messages.some(item => item.readMessageIds?.includes('qa-message-1'))).toBe(true);
    await button(page, 'Tillbaka').click();
    await expect(chat).toBeVisible();
    await expect(chat).not.toContainText('1');
  }
});

test('a chat draft survives Back only in its own conversation and clears on send', async ({ page }) => {
  await boot(page);
  await navigateTab(page, 'Chatt');
  const privateChat = page.getByRole('button', { name: /^Öppna konversation med QA Medlem/ });
  const composer = page.getByRole('textbox', { name: 'Meddelande', exact: true });
  const draft = 'Jag kan ta kvällspasset.';
  await privateChat.click();
  await composer.fill(draft);
  await button(page, 'Tillbaka').click();
  await button(page, 'Öppna konversation med QA Stallet').click();
  await expect(composer).toHaveValue('');
  await button(page, 'Tillbaka').click();
  await privateChat.click();
  await expect(composer).toHaveValue(draft);
  await button(page, 'Skicka meddelande').click();
  await expect(visibleText(page, draft)).toBeVisible();
  await button(page, 'Tillbaka').click();
  await privateChat.click();
  await expect(composer).toHaveValue('');
});

test('all schedule sections fit at 320px and search returns to the selected section', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await boot(page);
  await navigateTab(page, 'Schema');
  for (const label of ['Stallpass', 'Ridning', 'Tävling', 'Ridhus', 'Vård']) {
    await expect(button(page, label)).toBeInViewport({ ratio: 1 });
  }
  await button(page, 'Ridhus').click();
  const title = page.getByRole('heading', { name: 'Schema', exact: true });
  expect(await title.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  await button(page, 'Tävling').click();
  await button(page, 'Sök').click();
  const search = page.getByRole('textbox', { name: 'Sök i stallet', exact: true });
  for (const query of ['Medryttare', 'Saga']) {
    await search.fill(query);
    await expect(page.getByRole('button', { name: /QA Medlem Ryttare/ })).toBeVisible();
  }
  await button(page, 'Tillbaka').click();
  await expect(button(page, 'Tävling')).toHaveAttribute('aria-pressed', 'true');
});

test('the same open assignment can be reopened from the profile without claiming it', async ({ page }) => {
  await boot(page);
  for (let visit = 0; visit < 2; visit++) {
    await button(page, 'Öppna mer').click();
    await button(page, 'Min profil').click();
    await page.getByRole('button', { name: /^Visa Lunchfodring/ }).click();
    await expect(button(page, 'Ta detta pass')).toBeVisible();
    await button(page, 'Stäng passdetaljer').click();
    await expect(button(page, 'Stäng passdetaljer')).toHaveCount(0);
  }
});

test('Idag keeps the other tabs intact while explicit shortcuts still select the requested view', async ({ page }) => {
  await boot(page);
  await navigateTab(page, 'Hästar');
  const search = page.getByRole('textbox', { name: 'Sök häst efter namn' });
  await search.fill('Saga');
  await navigateTab(page, 'Chatt');
  await button(page, 'Privat').click();
  await navigateTab(page, 'Idag');
  await visibleText(page, 'Mitt schema').click();
  await button(page, 'Ridhus').click();
  await navigateTab(page, 'Idag');
  await navigateTab(page, 'Hästar');
  await expect(search).toHaveValue('Saga');
  await navigateTab(page, 'Chatt');
  await expect(button(page, 'Privat')).toHaveAttribute('aria-pressed', 'true');
  await navigateTab(page, 'Schema');
  await expect(button(page, 'Ridhus')).toHaveAttribute('aria-pressed', 'true');
  await navigateTab(page, 'Idag');
  await visibleText(page, 'Mitt schema').click();
  await button(page, 'Filtrera pass').click();
  await expect(button(page, 'Mina')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Lediga').click();
  await navigateTab(page, 'Idag');
  await visibleText(page, 'Hela schemat').click();
  await button(page, 'Filtrera pass').click();
  await expect(button(page, 'Alla')).toHaveAttribute('aria-pressed', 'true');
});

test('existing members return to the original tab from join and weekly choices', async ({ page }) => {
  await boot(page);
  await navigateTab(page, 'Flöde');
  for (const item of ['Gå med i ett annat stall', 'Mina fasta pass']) {
    await button(page, 'Öppna mer').click();
    await button(page, item).click();
    await button(page, 'Tillbaka').click();
    await expect(page.getByRole('heading', { name: 'Flöde', exact: true })).toBeVisible();
  }
});

test('desktop sidebar destinations return to the tab that opened them', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 920 });
  await boot(page);
  await button(page, 'Chatt').click();
  for (const item of ['Medlemmar', 'Kontakter', 'Hagar']) {
    await button(page, item).click();
    await expect(page.getByRole('heading', { name: item, exact: true })).toBeVisible();
    await button(page, 'Tillbaka').click();
    await expect(page.getByRole('heading', { name: 'Chatt', exact: true })).toBeVisible();
  }
});
