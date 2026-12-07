import { Hono } from 'hono';
import { requireApplicationRoles } from './application-role-middleware';
import type { ApplicationJwtVariables } from './application-jwt-middleware';

export async function runApplicationRoleMiddlewareSyntheticTests() {
  const app = new Hono<{ Variables: ApplicationJwtVariables }>();
  app.use('/admin/*', async (context, next) => {
    context.set('applicationUser', {
      id: 'canonical-admin',
      fullName: 'Canonical Admin',
      email: 'admin@example.invalid',
      role: 'ADMIN',
    });
    context.set('applicationIdentity', {
      userId: 'canonical-admin',
      email: 'admin@example.invalid',
      issuedAt: 1,
      expiresAt: 2,
    });
    await next();
  });
  app.use('/owner/*', async (context, next) => {
    context.set('applicationUser', {
      id: 'canonical-owner',
      fullName: 'Canonical Owner',
      email: 'owner@example.invalid',
      role: 'OWNER',
    });
    context.set('applicationIdentity', {
      userId: 'canonical-owner',
      email: 'owner@example.invalid',
      issuedAt: 1,
      expiresAt: 2,
    });
    await next();
  });
  app.use('/admin/*', requireApplicationRoles('ADMIN'));
  app.use('/owner/*', requireApplicationRoles('OWNER', 'ADMIN'));
  app.get('/admin/check', (context) => context.json({ role: context.get('applicationUser').role }));
  app.get('/owner/check', (context) => context.json({ role: context.get('applicationUser').role }));

  const adminAllowed = await app.request('/admin/check');
  // Exercise USER denial using a separate canonical principal, not caller-supplied claims.
  const userApp = new Hono<{ Variables: ApplicationJwtVariables }>();
  userApp.use('/admin/*', async (context, next) => {
    context.set('applicationUser', {
      id: 'canonical-user',
      fullName: 'Canonical User',
      email: 'user@example.invalid',
      role: 'USER',
    });
    context.set('applicationIdentity', {
      userId: 'canonical-user',
      email: 'user@example.invalid',
      issuedAt: 1,
      expiresAt: 2,
    });
    await next();
  });
  userApp.use('/admin/*', requireApplicationRoles('ADMIN'));
  userApp.use('/owner/*', requireApplicationRoles('OWNER', 'ADMIN'));
  userApp.get('/admin/check', (context) => context.json({ ok: true }));
  userApp.get('/owner/check', (context) => context.json({ ok: true }));
  const userDenied = await userApp.request('/admin/check');
  const userOwnerDenied = await userApp.request('/owner/check');
  const ownerAllowed = await app.request('/owner/check');

  return {
    canonicalAdminAllowed: adminAllowed.status === 200,
    canonicalOwnerAllowed: ownerAllowed.status === 200,
    canonicalUserDenied: userDenied.status === 403 && userOwnerDenied.status === 403,
    denialHasStableError: (await userDenied.json() as { error?: string }).error === 'Insufficient permissions',
    syntheticOnly: true,
  };
}
