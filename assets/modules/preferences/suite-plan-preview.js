// Display-only proposed prices. Never use this module as an entitlement or checkout source.
export const PROPOSED_PLANS=Object.freeze({
 free:Object.freeze({monthly:0,annual:0}),
 pro:Object.freeze({monthly:499,annual:3900}),
 elite:Object.freeze({monthly:1299,annual:null})
});
export function planQuote(plan,period){
 if(!Object.hasOwn(PROPOSED_PLANS,plan)||!['monthly','annual'].includes(period))throw Error('invalid-plan');
 const cents=PROPOSED_PLANS[plan][period];
 return cents===null?null:('$'+(cents/100).toFixed(2));
}
export const PRO_ANNUAL_SAVING=Math.round((1-PROPOSED_PLANS.pro.annual/(PROPOSED_PLANS.pro.monthly*12))*100);
