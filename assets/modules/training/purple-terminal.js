// A fixed command dispatcher; no shell, eval, network, or arbitrary SQL execution.
export function trainingHelp(id){
 return id==="PT-001"?"help · search <product name> · read customers · run control-test · clear · reset":"help · check <old-employee|new-employee|other-user> · revoke employee · run control-test · clear · reset";
}
export function dispatchTrainingCommand(id,model,input){
 const fail=message=>({message,events:[]});
 if(!["PT-001","PT-002"].includes(id)||typeof input!=="string"||input.length>200||/[\r\n\0]/.test(input))return fail("Invalid training command.");
 const command=input.trim();
 if(command==="help")return fail(trainingHelp(id));
 if(command==="clear"||command==="reset")return {action:command,message:command==="clear"?"Display cleared. Model state unchanged.":"Training model reset.",events:[]};
 try{
  let events;
  if(id==="PT-001"){
   if(command.startsWith("search ")&&command.slice(7).length<=160)events=[model.search(command.slice(7))];
   else if(command==="read customers")events=[model.readCustomers()];
   else if(command==="run control-test")events=[model.search("Notebook"),model.search("Analyst's handbook"),model.search("Missing product"),model.readCustomers()];
  }else{
   if(/^check (old-employee|new-employee|other-user)$/.test(command))events=[model.checkSession(command.slice(6))];
   else if(command==="revoke employee")events=[model.revoke()];
   else if(command==="run control-test")events=[model.checkSession("old-employee"),model.revoke(),...["old-employee","new-employee","other-user"].map(s=>model.checkSession(s))];
  }
  return events?{message:events.length+" simulated event(s) recorded.",events}:fail("Unknown command. Type help.");
 }catch{return fail("Training command could not be completed.");}
}
