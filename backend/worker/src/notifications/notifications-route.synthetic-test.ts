import { Hono } from 'hono';
import { apiErrorHandler } from '../http/api-error';
import {
  createDeleteNotificationHandler, createListNotificationsHandler,
  createMarkAllNotificationsReadHandler, createMarkNotificationReadHandler,
  createUnreadNotificationCountHandler,
} from './notifications-route';

const userA = { id: 'user-a', role: 'USER' };
const userB = { id: 'user-b', role: 'USER' };
export async function runNotificationsSyntheticTests(): Promise<Record<string, boolean>> {
  const rows: any[] = [
    { id: 'a-1', userId: userA.id, title: 'First', message: 'One', isRead: false, createdAt: '2026-01-03' },
    { id: 'a-2', userId: userA.id, title: 'Second', message: 'Two', isRead: true, createdAt: '2026-01-02' },
    { id: 'a-3', userId: userA.id, title: 'Third', message: 'Three', isRead: false, createdAt: '2026-01-01' },
    { id: 'b-1', userId: userB.id, title: 'Private', message: 'Other user', isRead: false, createdAt: '2026-01-04' },
  ];
  const store: any = {
    async list(id: string, skip: number, take: number) { return rows.filter(x => x.userId === id).sort((a,b) => b.createdAt.localeCompare(a.createdAt)).slice(skip, skip + take); },
    async count(id: string) { return rows.filter(x => x.userId === id).length; },
    async countUnread(id: string) { return rows.filter(x => x.userId === id && !x.isRead).length; },
    async findForUser(id: string, userId: string) { return rows.find(x => x.id === id && x.userId === userId) || null; },
    async markRead(id: string) { const row = rows.find(x => x.id === id); row.isRead = true; return row; },
    async markAllRead(id: string) { rows.filter(x => x.userId === id).forEach(x => x.isRead = true); },
    async delete(id: string) { const i = rows.findIndex(x => x.id === id); if (i >= 0) rows.splice(i, 1); },
  };
  const app = new Hono<{ Variables: { applicationUser: typeof userA } }>();
  app.onError(apiErrorHandler);
  app.use('*', async (c, next) => { c.set('applicationUser', c.req.header('x-user') === 'b' ? userB : userA); await next(); });
  app.get('/', createListNotificationsHandler(store));
  app.get('/unread-count', createUnreadNotificationCountHandler(store));
  app.patch('/read-all', createMarkAllNotificationsReadHandler(store));
  app.patch('/:id/read', createMarkNotificationReadHandler(store));
  app.delete('/:id', createDeleteNotificationHandler(store));
  const list = await app.request('/?page=1&limit=2');
  const listBody = await list.json() as any;
  const invalidPage = await app.request('/?page=0');
  const unread = await app.request('/unread-count');
  const otherUserRead = await app.request('/b-1/read', { method: 'PATCH', headers: { 'x-user': 'a' } });
  const marked = await app.request('/a-1/read', { method: 'PATCH' });
  const afterMark = await app.request('/unread-count');
  const allRead = await app.request('/read-all', { method: 'PATCH' });
  const afterAll = await app.request('/unread-count');
  const otherUserDelete = await app.request('/b-1', { method: 'DELETE', headers: { 'x-user': 'a' } });
  const deleted = await app.request('/a-2', { method: 'DELETE' });
  return {
    listIsTenantScopedAndPaginated: list.status === 200 && listBody.total === 3 && listBody.notifications.length === 2 && listBody.pagination.totalPages === 2,
    invalidPaginationRejected: invalidPage.status === 400,
    unreadCountIsTenantScoped: unread.status === 200 && (await unread.json() as any).unread === 2,
    otherUsersNotificationIsConcealed: otherUserRead.status === 404,
    ownerCanMarkOwnNotificationRead: marked.status === 200 && (await afterMark.json() as any).unread === 1,
    markAllReadIsTenantScoped: allRead.status === 200 && (await afterAll.json() as any).unread === 0 && rows.find(x => x.id === 'b-1')?.isRead === false,
    otherUsersNotificationCannotBeDeleted: otherUserDelete.status === 404 && rows.some(x => x.id === 'b-1'),
    ownNotificationCanBeDeleted: deleted.status === 200 && !rows.some(x => x.id === 'a-2'),
  };
}
