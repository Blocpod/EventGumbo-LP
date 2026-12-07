import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { checkoutParameters, verifyStripeEvent, checkoutUnavailable } from '../lib/payments.js';

test('future checkout uses the server booking amount and stable booking reference',()=>{
  const booking={id:'synthetic-booking',amount_cents:85000,currency:'usd',service_title:'Synthetic jazz service',payment_status:'unpaid',status:'reserved'};
  const params=checkoutParameters(booking,'https://eventgumbo.example');
  assert.equal(params.line_items[0].price_data.unit_amount,85000);assert.equal(params.metadata.booking_id,booking.id);assert.equal(params.client_reference_id,booking.id);assert.equal(params.mode,'payment');
  for(const amount of [0,-1,1.5,'85000',Number.MAX_SAFE_INTEGER])assert.throws(()=>checkoutParameters({...booking,amount_cents:amount},'https://eventgumbo.example'));
  assert.throws(()=>checkoutParameters({...booking,payment_status:'paid'},'https://eventgumbo.example'));
  assert.throws(()=>checkoutParameters({...booking,status:'cancelled'},'https://eventgumbo.example'));
  assert.throws(()=>checkoutParameters(booking,'http://untrusted.example'));
});
test('synthetic webhook signatures require the actual body, a fresh timestamp and test-mode event',()=>{
  const secret='whsec_'+'synthetic-fixture-only',timestamp=Math.floor(Date.now()/1000),event={id:'evt_synthetic',livemode:false,type:'checkout.session.completed',data:{object:{}}};
  const raw=Buffer.from(JSON.stringify(event));
  const sign=(bytes,time=timestamp)=>`t=${time},v1=${createHmac('sha256',secret).update(time+'.').update(bytes).digest('hex')}`;
  assert.deepEqual(verifyStripeEvent(raw,sign(raw),secret),event);
  assert.throws(()=>verifyStripeEvent(Buffer.from('{}'),sign(raw),secret),/Invalid signature/);
  assert.throws(()=>verifyStripeEvent(raw,sign(raw,timestamp-301),secret),/Expired/);
  assert.throws(()=>verifyStripeEvent(raw,'t='+timestamp+',v1='+'0'.repeat(64),secret),/Invalid signature/);
  const live=Buffer.from(JSON.stringify({...event,livemode:true}));assert.throws(()=>verifyStripeEvent(live,sign(live),secret),/Only test-mode/);
  assert.throws(()=>verifyStripeEvent(raw,sign(raw),''),/not configured/);
});
test('checkout remains disconnected and fails without a network call or payment state change',()=>{
  assert.throws(checkoutUnavailable,error=>error.status===503&&/no payment has been taken/.test(error.message));
});
