import {createAssistantPilot} from './assistant-pilot.mjs';
import {createAssistantAuthorizer} from './assistant-auth.mjs';
import {createAssistantQuota} from './assistant-quota.mjs';

// No export from a deployed Functions index or API route; no SDK initialization or provider.
export function createAssistantRuntime({enabled=false,site,projectId,appIds,auth,appCheck,db,perUserDaily,siteDaily,generate,now}={}){
 if(enabled!==true)return createAssistantPilot();
 if(typeof generate!=='function')throw new Error('Missing reviewed provider adapter');
 const authorize=createAssistantAuthorizer({site,projectId,appIds,auth,appCheck});
 const reserveQuota=createAssistantQuota({db,site,perUserDaily,siteDaily,now});
 return createAssistantPilot({enabled:true,site,authorize,reserveQuota,generate});
}
