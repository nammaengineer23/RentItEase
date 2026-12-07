import type { Context } from 'hono';
import { ApiError } from '../http/api-error';

type Principal = { id: string; role: string };
type RouteContext = Context<{ Variables: { applicationUser: Principal } }>;
type NotificationRow = Record<string, unknown> & { id: string; userId: string; isRead: boolean };
export interface NotificationsStore {
  list(userId: string, skip: number, take: number): Promise<NotificationRow[]>;
  count(userId: string): Promise<number>;
  countUnread(userId: string): Promise<number>;
  findForUser(id: string, userId: string): Promise<NotificationRow | null>;
  markRead(id: string): Promise<NotificationRow>;
  markAllRead(userId: string): Promise<void>;
  delete(id: string): Promise<void>;
}
function principal(c: RouteContext): Principal {
  const user = c.get('applicationUser');
  if (!user?.id) throw new ApiError('unauthorized', 'Authentication required.');
  return user;
}
function pagination(c: RouteContext) {
  const rawPage = c.req.query('page');
  const rawLimit = c.req.query('limit');
  const page = rawPage === undefined ? 1 : Number(rawPage);
  const limit = rawLimit === undefined ? 20 : Number(rawLimit);
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new ApiError('bad_request', 'Page must be a positive integer and limit must be between 1 and 100.');
  }
  return { page, limit, skip: (page - 1) * limit };
}
function notificationId(c: RouteContext) {
  const id = c.req.param('id');
  if (!id || id.length > 128) throw new ApiError('not_found', 'Notification not found.');
  return id;
}
export function createListNotificationsHandler(store: NotificationsStore) {
  return async (c: RouteContext) => {
    const user = principal(c), { page, limit, skip } = pagination(c);
    const [notifications, total, unread] = await Promise.all([
      store.list(user.id, skip, limit), store.count(user.id), store.countUnread(user.id),
    ]);
    return c.json({ total, unread, notifications, pagination: { page, limit, totalPages: Math.ceil(total / limit) } });
  };
}
export function createUnreadNotificationCountHandler(store: NotificationsStore) {
  return async (c: RouteContext) => {
    const user = principal(c);
    return c.json({ unread: await store.countUnread(user.id) });
  };
}
export function createMarkNotificationReadHandler(store: NotificationsStore) {
  return async (c: RouteContext) => {
    const user = principal(c), id = notificationId(c);
    if (!await store.findForUser(id, user.id)) throw new ApiError('not_found', 'Notification not found.');
    const notification = await store.markRead(id);
    return c.json({ message: 'Notification marked as read.', notification });
  };
}
export function createMarkAllNotificationsReadHandler(store: NotificationsStore) {
  return async (c: RouteContext) => {
    const user = principal(c);
    await store.markAllRead(user.id);
    return c.json({ message: 'All notifications marked as read.' });
  };
}
export function createDeleteNotificationHandler(store: NotificationsStore) {
  return async (c: RouteContext) => {
    const user = principal(c), id = notificationId(c);
    if (!await store.findForUser(id, user.id)) throw new ApiError('not_found', 'Notification not found.');
    await store.delete(id);
    return c.json({ message: 'Notification deleted successfully.' });
  };
}
