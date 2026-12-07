const baseUrl = (process.env.KEYCLOAK_SEED_BASE_URL ?? 'http://keycloak:8080').replace(/\/$/, '');
const adminRealm = process.env.KEYCLOAK_SEED_ADMIN_REALM ?? 'master';
const adminUsername = process.env.KEYCLOAK_SEED_ADMIN_USERNAME ?? 'admin';
const adminPassword = process.env.KEYCLOAK_SEED_ADMIN_PASSWORD;
const realm = process.env.KEYCLOAK_SEED_REALM ?? 'dms';
const email = (process.env.KEYCLOAK_SEED_EMAIL ?? 'smoke@example.test').trim().toLowerCase();
const password = process.env.KEYCLOAK_SEED_PASSWORD;
const name = (process.env.KEYCLOAK_SEED_NAME ?? 'DMS E2E Admin').trim();
const redirectOrigins = (process.env.KEYCLOAK_SEED_REDIRECT_ORIGINS ?? 'http://localhost:5180,http://127.0.0.1:5180')
  .split(',')
  .map((origin) => origin.trim().replace(/\/$/, ''))
  .filter(Boolean);
const roleNames = (process.env.KEYCLOAK_SEED_ROLES ?? 'super_admin,workspace_admin')
  .split(',')
  .map((role) => role.trim())
  .filter(Boolean);

if (!adminPassword || !password) {
  throw new Error('KEYCLOAK_SEED_ADMIN_PASSWORD and KEYCLOAK_SEED_PASSWORD are required.');
}

async function waitForKeycloak() {
  for (let attempt = 1; attempt <= 60; attempt += 1) {
    try {
      const response = await fetch(`${baseUrl}/realms/${encodeURIComponent(realm)}`, {
        signal: AbortSignal.timeout(3000),
      });
      if (response.ok) return;
    } catch {
      // Keycloak may still be completing its database startup.
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error('Keycloak did not become ready within 120 seconds.');
}

async function request(path, init = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    signal: init.signal ?? AbortSignal.timeout(10000),
    headers: {
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok) {
    const detail = (await response.text().catch(() => '')).slice(0, 500);
    throw new Error(`Keycloak request ${init.method ?? 'GET'} ${path} failed (${response.status}): ${detail}`);
  }
  // Keycloak returns 201 with an empty body when creating users/roles.
  const body = await response.text();
  return body.trim() ? JSON.parse(body) : undefined;
}

async function getAdminToken() {
  const body = new URLSearchParams({
    grant_type: 'password',
    client_id: 'admin-cli',
    username: adminUsername,
    password: adminPassword,
  });
  const response = await fetch(`${baseUrl}/realms/${encodeURIComponent(adminRealm)}/protocol/openid-connect/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    throw new Error(`Keycloak admin token request failed (${response.status}).`);
  }
  const payload = await response.json();
  if (!payload.access_token) throw new Error('Keycloak admin token response missing access_token.');
  return payload.access_token;
}

async function withAuth(path, token, init = {}) {
  return request(path, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
  });
}

await waitForKeycloak();
const token = await getAdminToken();
const encodedEmail = encodeURIComponent(email);
const users = await withAuth(`/admin/realms/${encodeURIComponent(realm)}/users?email=${encodedEmail}&exact=true`, token);
let user = users.find((candidate) => candidate.email?.toLowerCase() === email) ?? users[0];

if (!user?.id) {
  await withAuth(`/admin/realms/${encodeURIComponent(realm)}/users`, token, {
    method: 'POST',
    body: JSON.stringify({
      username: email,
      email,
      firstName: name.split(/\s+/)[0] ?? name,
      lastName: name.split(/\s+/).slice(1).join(' '),
      enabled: true,
      emailVerified: true,
      requiredActions: [],
    }),
  });
  const created = await withAuth(`/admin/realms/${encodeURIComponent(realm)}/users?email=${encodedEmail}&exact=true`, token);
  user = created.find((candidate) => candidate.email?.toLowerCase() === email) ?? created[0];
}

if (!user?.id) throw new Error('Unable to resolve seeded Keycloak user ID.');

const userPath = `/admin/realms/${encodeURIComponent(realm)}/users/${encodeURIComponent(user.id)}`;
await withAuth(userPath, token, {
  method: 'PUT',
  body: JSON.stringify({ username: email, email, enabled: true, emailVerified: true, requiredActions: [] }),
});
await withAuth(`${userPath}/reset-password`, token, {
  method: 'PUT',
  body: JSON.stringify({ type: 'password', temporary: false, value: password }),
});

const existingMappings = await withAuth(`${userPath}/role-mappings/realm`, token);
const existingRoleNames = new Set(existingMappings.map((mapping) => mapping.name));
const rolesToAdd = [];
for (const roleName of roleNames) {
  let role;
  try {
    role = await withAuth(`/admin/realms/${encodeURIComponent(realm)}/roles/${encodeURIComponent(roleName)}`, token);
  } catch (error) {
    if (!String(error).includes('(404)')) throw error;
    await withAuth(`/admin/realms/${encodeURIComponent(realm)}/roles`, token, {
      method: 'POST',
      body: JSON.stringify({ name: roleName }),
    });
    role = await withAuth(`/admin/realms/${encodeURIComponent(realm)}/roles/${encodeURIComponent(roleName)}`, token);
  }
  if (!existingRoleNames.has(roleName)) rolesToAdd.push(role);
}
if (rolesToAdd.length > 0) {
  await withAuth(`${userPath}/role-mappings/realm`, token, {
    method: 'POST',
    body: JSON.stringify(rolesToAdd),
  });
}

try {
  const clients = await withAuth(`/admin/realms/${encodeURIComponent(realm)}/clients`, token);
  for (const client of clients.filter((c) => c.clientId === 'dms-web' || c.clientId === 'dms-api')) {
    const requiredRedirects = [
      ...redirectOrigins.map((origin) => `${origin}/*`),
      'http://localhost:*',
      'http://127.0.0.1:*',
    ];
    const requiredOrigins = [
      '+',
      ...redirectOrigins,
    ];
    const mergedRedirects = Array.from(new Set([...(client.redirectUris ?? []), ...requiredRedirects]));
    const mergedOrigins = Array.from(new Set([...(client.webOrigins ?? []), ...requiredOrigins]));
    await withAuth(`/admin/realms/${encodeURIComponent(realm)}/clients/${encodeURIComponent(client.id)}`, token, {
      method: 'PUT',
      body: JSON.stringify({
        ...client,
        redirectUris: mergedRedirects,
        webOrigins: mergedOrigins,
      }),
    });
  }
} catch (error) {
  console.warn('Client redirect URIs sync warning:', error.message);
}

console.log(JSON.stringify({ ok: true, realm, email, roles: roleNames }));
