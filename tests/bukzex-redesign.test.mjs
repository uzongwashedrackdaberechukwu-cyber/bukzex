import test from "node:test";
import assert from "node:assert/strict";
import { isStackOrder, orderDate, stackStatus, formatRemaining } from "../src/lib/stack-status.js";
import { parseNgnMinor, priceWithMarkup } from "../src/lib/catalogue-drafts.js";
const now = Date.parse("2026-12-04T12:00:00Z"), day = 86400000;
const paid = {service_key:"marketplace", status:"completed", payment_status:"paid", fulfillment_status:"fulfilled", subscription_status:"active", service_starts_at:now-10*day, service_ends_at:now+20*day};
test("paid active plan uses actual start/end and time remaining",()=>{const s=stackStatus(paid,true,now);assert.equal(s.bucket,"active");assert.equal(s.days,20);assert.equal(s.progress,33);assert.equal(s.access,true);});
test("active plan within seven days is expiring",()=>assert.equal(stackStatus({...paid,service_ends_at:now+7*day},true,now).bucket,"expiring"));
test("expired or suspended plans cannot display credentials",()=>{for(const order of [{...paid,service_ends_at:now},{...paid,subscription_status:"suspended"},{...paid,payment_status:"refunded"}]){const s=stackStatus(order,true,now);assert.equal(s.bucket,"ended");assert.equal(s.access,false);}});
test("payment alone is not fulfilment",()=>{const s=stackStatus({status:"pending",payment_status:"completed",service_ends_at:now+day},true,now);assert.equal(s.bucket,"pending");assert.equal(s.access,false);});
test("missing or malformed expiry does not invent an active countdown",()=>{const s=stackStatus({...paid,service_ends_at:"not-a-date"},true,now);assert.equal(s.bucket,"unknown");assert.equal(s.days,null);assert.equal(s.progress,null);});
test("stack limits to digital plans and rentals and accepts Firebase timestamps",()=>{assert.equal(isStackOrder({service_key:"rental"}),true);assert.equal(isStackOrder({service_key:"vtu"}),false);assert.equal(orderDate({toDate:()=>new Date(now)}),now);});
test("admin prices accept only safe, explicit cents",()=>{assert.equal(parseNgnMinor("1390.25"),139025);assert.equal(parseNgnMinor("0"),0);for(const v of ["","1.005","1e3","-1","NaN","9007199254740992"])assert.equal(parseNgnMinor(v),null);});
test("markup is rounded once in minor units, capped and rejects unsafe prices",()=>{assert.equal(priceWithMarkup(570000,"10"),"6270.00");assert.equal(priceWithMarkup(101,"0.5"),"1.02");assert.equal(priceWithMarkup(100,"1000"),"11.00");assert.equal(priceWithMarkup(100,"1001"),null);assert.equal(priceWithMarkup(Number.MAX_SAFE_INTEGER,"1000"),null);});

test("remaining time never rounds a partial day up",()=>{
  assert.equal(formatRemaining(now+28*day+5*3600000,now),"28d 5h left");
  assert.equal(formatRemaining(now+7*day+23*3600000,now),"7d 23h left");
  assert.equal(formatRemaining(now+30000,now),"Less than 1 min left");
  assert.equal(formatRemaining(now,now),"Expired");
});
test("elapsed progress fills as a plan is used",()=>{
  for(const [used,expected] of [[1,3],[22,73],[29,96],[30,100]]){
    const start=now-used*day;
    assert.equal(stackStatus({...paid,service_starts_at:start,service_ends_at:start+30*day},true,now).progress,expected);
  }
});
