import test from 'node:test';import assert from 'node:assert/strict';
import {normalizePhone,validateDeal,stats,proposals,rfqDraft} from '../public/core.mjs';
const d={id:'1',name:'Test',phone:'90 123 45 67',destination:'Dubai',pax:2,amount:900,currency:'USD',stage:'new',source:'Telegram',product:'Турпакет'};
test('phone normalized',()=>assert.equal(normalizePhone(d.phone),'+998901234567'));
test('validate and reject invalid input',()=>{assert.equal(validateDeal(d).pax,2);for(const patch of [{pax:0},{amount:-1},{phone:'abc'},{stage:'x'},{name:''}])assert.throws(()=>validateDeal({...d,...patch}));});
test('currencies not mixed',()=>assert.deepEqual(stats([{...d,stage:'won'},{...d,stage:'won',currency:'UZS',amount:50000}],[],'2026-12-27').totals,{USD:900,UZS:50000}));
test('follow-up proposals do not duplicate active tasks',()=>{assert.equal(proposals([d],[],'2026-12-27').length,1);assert.equal(proposals([d],[{deal_id:'1',done:false}],'2026-12-27').length,0);});
test('RFQ draft does not export PII or publish',()=>{const r=rfqDraft(d);assert.equal(r.destination,'Dubai');assert.ok(!('phone' in r)&&!('name' in r));});
