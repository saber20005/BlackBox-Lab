// Public catalog identifiers from the owner's Sandbox dashboard (2026-12-04).
// Never use these for live checkout or as proof of payment.
export const SANDBOX_PRODUCT_ID='pro_01m917e79868y14w6y48skt3kg';
export const SANDBOX_PLANS=Object.freeze({
 monthly:Object.freeze({id:'pri_01m917venn0th98m90ebkw3vy8',interval:'month',amount:'499'}),
 annual:Object.freeze({id:'pri_01m9184gnef2c0g2pn5nwgkf4k',interval:'year',amount:'3900'})
});
export function validateSandboxPrice(price){
 const plan=Object.values(SANDBOX_PLANS).find(p=>p.id===price?.id);
 if(!plan||price.product_id!==SANDBOX_PRODUCT_ID||price.status!=='active'||price.type!=='standard'||price.unit_price?.currency_code!=='USD'||price.unit_price.amount!==plan.amount||price.billing_cycle?.interval!==plan.interval||price.billing_cycle.frequency!==1||price.trial_period!==null||price.quantity?.minimum!==1||price.quantity.maximum!==1||!Array.isArray(price.unit_price_overrides)||price.unit_price_overrides.length!==0)throw Error('sandbox-catalog-mismatch');
 return plan;
}
