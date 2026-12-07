import { Hono } from 'hono';
import { apiErrorHandler } from '../http/api-error';
import {
  createListMyPropertyEnquiriesHandler, createListOwnerPropertyEnquiriesHandler,
  createPropertyEnquiryHandler, createUpdatePropertyEnquiryStatusHandler,
} from './property-enquiries-route';

const owner = { id: 'owner-1', role: 'OWNER' };
const sender = { id: 'sender-1', role: 'USER' };
const admin = { id: 'admin-1', role: 'ADMIN' };
const outsider = { id: 'outsider-1', role: 'USER' };
export async function runPropertyEnquiriesSyntheticTests(): Promise<Record<string, boolean>> {
  const rows: any[] = [];
  const store: any = {
    async findEnquiryProperty(id: string) {
      if (id === 'rent') return { id, ownerId: owner.id, transactionType: 'RENT', isVerified: true, isAvailable: true };
      if (id === 'own') return { id, ownerId: sender.id, transactionType: 'SALE', isVerified: true, isAvailable: true };
      if (id === 'hidden') return { id, ownerId: owner.id, transactionType: 'SALE', isVerified: false, isAvailable: true };
      return id === 'sale' ? { id, ownerId: owner.id, transactionType: 'SALE', isVerified: true, isAvailable: true } : null;
    },
    async createEnquiry(input: any) {
      const row = { id: 'enquiry-1', ...input, status: 'OPEN' };
      rows.push(row); return row;
    },
    async listMine(id: string) { return rows.filter(x => x.senderId === id); },
    async listForOwner(id: string) { return rows.filter(x => x.propertyId === 'sale' && id === owner.id); },
    async findForStatus(id: string) { const row = rows.find(x => x.id === id); return row ? { id, property: { ownerId: owner.id } } : null; },
    async updateStatus(id: string, status: string) { const row = rows.find(x => x.id === id); row.status = status; return row; },
  };
  const app = new Hono<{ Bindings: { PROPERTY_MARKETPLACE_ENABLED?: string }; Variables: { applicationUser: typeof owner } }>();
  app.onError(apiErrorHandler);
  app.use('*', async (c, next) => {
    const k = c.req.header('x-user') || 'sender';
    c.set('applicationUser', k === 'owner' ? owner : k === 'admin' ? admin : k === 'outsider' ? outsider : sender);
    await next();
  });
  app.post('/', createPropertyEnquiryHandler(store));
  app.get('/mine', createListMyPropertyEnquiriesHandler(store));
  app.get('/owner', createListOwnerPropertyEnquiriesHandler(store));
  app.patch('/:id/status', createUpdatePropertyEnquiryStatusHandler(store));
  const env = { PROPERTY_MARKETPLACE_ENABLED: 'true' };
  const request = (path: string, init?: RequestInit, bindings = env) => app.request(path, init, bindings);
  const create = await request('/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ propertyId: 'sale', message: 'Is this property still available?' }) });
  const createdBody = await create.json() as any;
  const disabled = await request('/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ propertyId: 'sale', message: 'Interested in this property' }) }, { PROPERTY_MARKETPLACE_ENABLED: 'false' });
  const rent = await request('/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ propertyId: 'rent', message: 'Interested in this rental' }) });
  const self = await request('/', { method: 'POST', headers: { 'content-type': 'application/json', 'x-user': 'owner' }, body: JSON.stringify({ propertyId: 'own', message: 'I want to enquire' }) });
  const hidden = await request('/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ propertyId: 'hidden', message: 'Interested in this property' }) });
  const shortMessage = await request('/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ propertyId: 'sale', message: 'no' }) });
  const mine = await request('/mine');
  const ownerInbox = await request('/owner', { headers: { 'x-user': 'owner' } });
  const outsiderUpdate = await request('/enquiry-1/status', { method: 'PATCH', headers: { 'content-type': 'application/json', 'x-user': 'outsider' }, body: JSON.stringify({ status: 'CLOSED' }) });
  const ownerUpdate = await request('/enquiry-1/status', { method: 'PATCH', headers: { 'content-type': 'application/json', 'x-user': 'owner' }, body: JSON.stringify({ status: 'CONTACTED', note: 'Called customer' }) });
  const adminUpdate = await request('/enquiry-1/status', { method: 'PATCH', headers: { 'content-type': 'application/json', 'x-user': 'admin' }, body: JSON.stringify({ status: 'CLOSED' }) });
  const invalidStatus = await request('/enquiry-1/status', { method: 'PATCH', headers: { 'content-type': 'application/json', 'x-user': 'owner' }, body: JSON.stringify({ status: 'DELETED' }) });
  return {
    enquiryCreatedForEligibleSaleListing: create.status === 201 && createdBody.success === true && createdBody.enquiry?.status === 'OPEN',
    marketplaceFlagRequired: disabled.status === 400,
    rentalListingRejected: rent.status === 404,
    ownListingEnquiryRejected: self.status === 400,
    unverifiedListingRejected: hidden.status === 404,
    shortMessageRejected: shortMessage.status === 400,
    senderCanListOwnEnquiries: mine.status === 200 && (await mine.json() as any[]).length === 1,
    ownerInboxScopedToOwnedListings: ownerInbox.status === 200 && (await ownerInbox.json() as any[]).length === 1,
    unrelatedUserCannotUpdateStatus: outsiderUpdate.status === 403,
    ownerCanUpdateStatus: ownerUpdate.status === 200,
    adminCanUpdateStatus: adminUpdate.status === 200,
    invalidStatusRejected: invalidStatus.status === 400,
  };
}
