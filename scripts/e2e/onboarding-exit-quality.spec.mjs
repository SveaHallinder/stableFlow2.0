import { Buffer } from 'node:buffer';
import { URL } from 'node:url';
import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

async function bootIncompleteOwner(page) {
  const user = { id: '00000000-0000-4000-8000-000000000281', aud: 'authenticated', role: 'authenticated',
    email: 'offline-onboarding@example.test', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
  const stableId = '00000000-0000-4000-8000-000000000282';
  const profile = { id: user.id, full_name: 'Offline stallägare', onboarding_dismissed: false };
  const tables = {
    profiles: [profile],
    stable_members: [{ stable_id: stableId, user_id: user.id, role: 'admin', access: 'owner', horse_ids: [] }],
    stables: [{ id: stableId, name: 'Offline nytt stall', created_by: user.id, settings: {} }],
    conversations: [{ id: '00000000-0000-4000-8000-000000000283', stable_id: stableId, is_group: true, title: 'Offline nytt stall' }],
  };
  const token = [{ alg: 'HS256', typ: 'JWT' }, { sub: user.id, exp: 4102444800 }]
    .map(value => Buffer.from(JSON.stringify(value)).toString('base64url')).join('.') + '.offline-signature';
  const controls = { writes: [], unexpected: [], errors: [], logouts: 0, rejectLogout: false };
  page.on('pageerror', error => controls.errors.push(error.message));
  // The real Auth SDK and app use only this synthetic account. Both network
  // barriers are installed before navigation; no hosted session is reused.
  await page.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*',
      'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS' };
    const respond = (json, status = 200) => route.fulfill({ json, status, headers });
    if (!/\/(auth|rest|functions|storage|realtime)\/v1(?:\/|$)/.test(url.pathname)) {
      if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return route.continue();
      controls.unexpected.push({ method: request.method(), path: url.pathname });
      return route.abort('blockedbyclient');
    }
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (url.pathname === '/auth/v1/token' && request.method() === 'POST') {
      return respond({ access_token: token, refresh_token: 'offline-onboarding-refresh', token_type: 'bearer', expires_in: 3600, user });
    }
    if (url.pathname === '/auth/v1/user' && request.method() === 'GET') return respond(user);
    if (url.pathname === '/auth/v1/logout' && request.method() === 'POST') {
      controls.logouts += 1;
      if (controls.rejectLogout) return respond({ message: 'Offline logout failure' }, 500);
      return route.fulfill({ status: 204, headers });
    }
    const rpc = url.pathname.match(/^\/rest\/v1\/rpc\/([^/]+)$/)?.[1];
    if (request.method() === 'POST' && rpc === 'accept_pending_invites') return respond(0);
    if (request.method() === 'POST' && rpc === 'get_member_directory') return respond([profile]);
    if (request.method() === 'POST' && ['own_chat_read_state', 'mark_chat_messages_read'].includes(rpc)) {
      const body = request.postDataJSON();
      expect(body.expected_user_id).toBe(user.id);
      expect(body.target_conversation_id).toBe(tables.conversations[0].id);
      expect(body.message_ids).toEqual([]);
      return respond({ user_id: user.id, conversation_id: body.target_conversation_id, complete: true,
        requested_message_ids: [], read_message_ids: [], known_read_message_ids: [], unread_message_ids: [] });
    }
    if (request.method() === 'POST' && rpc === 'own_account_deletion_status') {
      return respond({ user_id: user.id, status: 'not_started', auth_present: true, profile_present: true,
        requires_owner: true, affected_stable_count: 1, replacement_owners: [], replacement_user_id: null, prepared_at: null });
    }
    if (request.method() === 'POST' && rpc === 'own_account_media_status') {
      return respond({ user_id: user.id, complete: true, blocked_count: 0, requires_owner: true,
        affected_stable_count: 1, replacement_owners: [],
        own: { plan_id: null, plan_generation: null, reselect_allowed: false, reselect_blocked_reason: null,
          replacement_user_id: null, state: 'not_started', delete_count: 0, transfer_count: 0,
          copied_count: 0, removed_count: 0, next_copy_item_id: null, next_remove_item_id: null }, incoming: [] });
    }
    const table = url.pathname.match(/^\/rest\/v1\/([^/]+)$/)?.[1];
    if (request.method() === 'PATCH' && table === 'profiles') {
      const updates = request.postDataJSON();
      controls.writes.push(updates);
      Object.assign(profile, updates);
      return respond(profile);
    }
    if (request.method() === 'GET' && table) {
      const rows = tables[table] ?? [];
      return respond(request.headers().accept?.includes('vnd.pgrst.object') ? rows[0] ?? null : rows);
    }
    controls.unexpected.push({ method: request.method(), path: url.pathname });
    return route.abort('blockedbyclient');
  });
  await page.routeWebSocket(/.*/, socket => socket.close());
  await page.goto('/');
  await page.getByPlaceholder('namn@exempel.se').fill(user.email);
  await page.getByPlaceholder('Minst 8 tecken').fill('OfflineFixture1234!');
  await page.getByRole('button', { name: 'Logga in', exact: true }).last().click();
  await expect(page.getByText('Välkommen till ditt stall', { exact: true })).toBeVisible();
  return controls;
}

for (const exitLabel of ['Gör senare', 'Stäng onboarding']) {
  test(`${exitLabel} lets an incomplete owner use Idag after reload and resume setup`, async ({ page }) => {
    const controls = await bootIncompleteOwner(page);
    await page.getByRole('button', { name: exitLabel, exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Idag', exact: true })).toBeVisible();
    await expect.poll(() => controls.writes).toEqual([{ onboarding_dismissed: true }]);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Idag', exact: true })).toBeVisible();
    await page.getByText('Starta onboarding', { exact: true }).click();
    await expect(page.getByText('Välkommen till ditt stall', { exact: true })).toBeVisible();
    expect(controls.unexpected).toEqual([]);
    expect(controls.errors).toEqual([]);
  });
}

test('an incomplete owner can open settings, notifications and their own logout control', async ({ page }) => {
  const controls = await bootIncompleteOwner(page);
  await page.goto('/settings');
  await expect(page.getByText('Inställningar', { exact: true })).toBeVisible();
  await page.getByText('Notiser', { exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/notifications$/);
  await expect(page.getByRole('heading', { name: 'Notiser', exact: true })).toBeVisible();
  await expect(page.getByText('Push-notiser', { exact: true })).toBeVisible();
  await page.goto('/settings/account');
  await expect(page.getByText('Radera konto', { exact: true }).first()).toBeVisible();
  await page.getByText('Logga ut', { exact: true }).click();
  await expect(page.getByPlaceholder('namn@exempel.se')).toBeVisible();
  expect(controls.logouts).toBe(1);
  expect(controls.writes).toEqual([]);
  expect(controls.unexpected).toEqual([]);
  expect(controls.errors).toEqual([]);
});

test('a failed logout keeps the owner signed in after reload and permits a confirmed retry', async ({ page }) => {
  const controls = await bootIncompleteOwner(page);
  await page.goto('/settings/account');
  controls.rejectLogout = true;
  await page.getByText('Logga ut', { exact: true }).click();
  await expect(page.getByText('Kunde inte logga ut.', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Konto', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Konto', exact: true })).toBeVisible();
  await expect(page.getByPlaceholder('Ditt namn', { exact: true })).toHaveValue('Offline stallägare');
  controls.rejectLogout = false;
  await page.getByText('Logga ut', { exact: true }).click();
  await expect(page.getByPlaceholder('namn@exempel.se')).toBeVisible();
  expect(controls.logouts).toBe(2);
  expect(controls.writes).toEqual([]);
  expect(controls.unexpected).toEqual([]);
  expect(controls.errors).toEqual([]);
});
