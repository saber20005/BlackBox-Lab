import test from 'node:test';
import assert from 'node:assert/strict';
import {SANDBOX_PRODUCT_ID,SANDBOX_PLANS,validateSandboxPrice} from '../paddle-sandbox-catalog.js';
const price=p=>({id:p.id,product_id:SANDBOX_PRODUCT_ID,status:'active',type:'standard',unit_price:{amount:p.amount,currency_code:'USD'},billing_cycle:{interval:p.interval,frequency:1},trial_period:null,quantity:{minimum:1,maximum:1},unit_price_overrides:[]});
test('both configured sandbox prices require exact approved catalog details',()=>{
 for(const p of Object.values(SANDBOX_PLANS)){
  const v=price(p);assert.equal(validateSandboxPrice(v),p);
  for(const bad of [{id:'pri_other'},{product_id:'pro_other'},{status:'archived'},{type:'custom'},{unit_price:{amount:'3999',currency_code:'USD'}},{unit_price:{amount:p.amount,currency_code:'EUR'}},{billing_cycle:{interval:p.interval,frequency:2}},{quantity:{minimum:1,maximum:2}},{trial_period:{interval:'day',frequency:7}},{unit_price_overrides:[{}]}])assert.throws(()=>validateSandboxPrice({...v,...bad}),/sandbox-catalog-mismatch/);
 }
});
