import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dispatch } from '../../src/shipping/providers.js';
import { ShippingController } from '../../src/shipping/shipping.controller.js';

test('draft uses the order carrier, falling back to the shared sender for legacy profiles', async () => {
  const origin = { name: 'Иван Иванов', phone: '+375291234567', city: 'Минск', address: 'Дом 1' };
  const other = { ...origin, address: 'Дом 2' };
  const parcel = { name: 'Пакет', weight: 500, length: 35, width: 25, height: 5 };
  const legacy = { origin, carriers: ['BELPOST', 'EUROPOST'], templates: [parcel] };
  for (const [settings, expected] of [
    [legacy, origin],
    [{ ...legacy, origins: { EUROPOST: other } }, other],
    [{ ...legacy, origins: { BELPOST: other } }, origin],
  ] as const) {
    const db = {
      shippingProfile: { findUnique: async () => ({ dispatch: dispatch.parse(settings) }) },
      buyRequest: {
        findFirst: async () => ({ recipient: { ...origin, carrier: 'EUROPOST', kind: 'POINT', postalCode: '' } }),
        updateMany: async () => ({ count: 1 }),
      },
    };
    const controller = new ShippingController(db as never);
    const draft = await controller.draft({ id: 'seller' } as never, 'order', parcel);
    assert.deepEqual(draft.origin, expected);
  }
});

test('disabled carriers are excluded before setup, after setup, and when all are off', async () => {
  const { checkoutOptions } = await import('../../src/shipping/options.js');
  const configured = { origin: {name:'Иван Иванов',phone:'+375291234567',city:'Минск',address:'Дом 1'}, carriers:['BELPOST','EUROPOST'], templates:[] };
  const db = { shippingProfile: { findMany: async () => [
    {userId:'manual',dispatch:null,disabledCarriers:['CDEK']},
    {userId:'shop',dispatch:configured,disabledCarriers:['BELPOST']},
    {userId:'off',dispatch:configured,disabledCarriers:['BELPOST','EUROPOST']},
    {userId:'restored',dispatch:configured,disabledCarriers:[]},
  ] } } as unknown as Parameters<typeof checkoutOptions>[0];
  const result = await checkoutOptions(db, ['manual','shop','off','restored']);
  assert.deepEqual(result.manual.carriers,['BELPOST','EUROPOST']);
  assert.deepEqual(result.shop.carriers,['EUROPOST']);
  assert.deepEqual(result.off.carriers,[]);
  assert.deepEqual(result.restored.carriers,configured.carriers);
});
