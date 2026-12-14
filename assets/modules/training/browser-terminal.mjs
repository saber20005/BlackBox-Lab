export function createTerminal({mission=false,independent=false,scenario='auth',exam=false}={}) {
  const dirs = new Set(["/","/home","/home/student","/home/student/lab","/home/student/lab/logs"]);
  const files = new Map([["/home/student/lab/README.txt","BLACKBOX fictional training lab\nRead logs/auth.log and find failed login events."],["/home/student/lab/logs/auth.log","09:01 demo login FAILED\n09:02 demo login FAILED\n09:03 demo login SUCCESS\n09:04 scheduled update OK"]]);
  if(mission){
    files.set("/home/student/lab/README.txt","BLACKBOX SOC mission (synthetic)\nFind the failed login events, count them and identify the subsequent successful login.\nRead the complete auth.log before preparing the handoff.");
  }
  if(independent){
    files.set("/home/student/lab/README.txt","Synthetic training environment. Review the available evidence and write your own findings. No real system access.");
    if(scenario==="auth")files.set("/home/student/lab/logs/auth.log","09:01 demo login FAILED src=192.0.2.10\n09:02 demo login FAILED src=192.0.2.10\n09:03 demo login SUCCESS src=192.0.2.10");
  }
  const network=independent&&scenario==="network";
  if(network){
    files.delete("/home/student/lab/logs/auth.log");
    files.set("/home/student/lab/logs/dns.log","10:00 client=192.0.2.15 query=updates.example answer=198.51.100.20\n10:01 client=192.0.2.15 query=sync-check.example answer=198.51.100.21\n10:02 client=192.0.2.30 query=updates.example answer=198.51.100.20");
    files.set("/home/student/lab/logs/flow.log","10:00 src=192.0.2.15 dst=198.51.100.20 port=443 bytes_out=280 bytes_in=8800\n10:01 src=192.0.2.15 dst=198.51.100.21 port=443 bytes_out=48000 bytes_in=620\n10:02 src=192.0.2.30 dst=198.51.100.20 port=443 bytes_out=310 bytes_in=9200\n10:03 src=192.0.2.15 dst=198.51.100.21 port=443 bytes_out=51000 bytes_in=640");
    files.set("/home/student/lab/logs/change.log","09:50 CHG-205 approved destination=updates.example purpose=software-update\n10:05 analyst-note destination=sync-check.example owner=unknown approval=not-found");
  }
  if(independent&&["linux","web"].includes(scenario)){
    files.delete("/home/student/lab/logs/auth.log");
    const data=scenario==="linux"?{
      "files.log":"2026-12-12T08:10Z path=/srv/reports/weekly.csv owner=reports group=analysts mode=0640\n2026-12-12T08:16Z path=/srv/reports/weekly.csv owner=reports group=analysts mode=0666\n2026-12-12T08:17Z path=/srv/reports/archive.csv owner=reports group=analysts mode=0640",
      "audit.log":"08:15 session=svc-maint action=login result=success\n08:16 session=svc-maint action=mode-change target=/srv/reports/weekly.csv old=0640 new=0666\n08:20 session=svc-maint action=logout result=success",
      "change.log":"CHG-310 approved scope=/srv/reports/archive.csv action=backup window=08:00-08:30\n08:25 weekly.csv permission-change approval=not-found"
    }:{
      "access.log":"11:00 request=R101 method=GET path=/reports/17 status=200 session=S1\n11:01 request=R102 method=GET path=/reports/18 status=200 session=S1\n11:02 request=R103 method=GET path=/reports/19 status=403 session=S1",
      "authorization.log":"R101 user=alice resource=17 owner=alice policy=owner-check decision=allow\nR102 user=alice resource=18 owner=bob policy=owner-check decision=missing\nR103 user=alice resource=19 owner=carol policy=owner-check decision=deny",
      "application.log":"R101 route=report-view records_returned=1\nR102 route=report-view records_returned=1\nR103 route=report-view records_returned=0\n11:04 incident-note response-content=not-retained"
    };
    for(const [name,value] of Object.entries(data))files.set("/home/student/lab/logs/"+name,value);
  }
  const inspected=new Set(),readRows=new Map();
  const markRead=(path,rows)=>{
    if(!independent||!rows.length||!path.includes("/lab/logs/"))return;
    const name=path.split("/").at(-1);
    if(name==="auth.log"||exam){
      if(!readRows.has(path))readRows.set(path,new Set());
      for(const item of rows)readRows.get(path).add(typeof item==="string"?item:item.row);
      if(!files.get(path).split("\n").every(row=>readRows.get(path).has(row)))return;
    }
    inspected.add(name);
  };
  const home="/home/student";
  let cwd=home, tasks=new Set();
  const absolute = (value) => {
    const path = value === "~" ? home : value.startsWith("~/") ? home + value.slice(1) : value.startsWith("/") ? value : cwd + "/" + value;
    const parts=[];
    for (const part of path.split("/")) {
      if (part === "..") parts.pop();
      else if (part && part !== ".") parts.push(part);
    }
    return "/" + parts.join("/");
  };
  const state = (output="",clear=false) => ({output,clear,cwd,completed:[...tasks],inspected:[...inspected]});
  return {
    run(raw) {
      if (typeof raw !== "string" || raw.length > 256) return state("الأمر غير صالح أو طويل جدًا.");
      const line=raw.trim();
      if (!line) return state();
      if (/[;&|<>`$\\\r\n]/.test(line)) return state("المحاكي لا يدعم التركيبات أو تنفيذ أوامر النظام.");
      const words=line.split(/\s+/), cmd=words.shift();
      const args=words;
      const usage = syntax => state("الاستخدام: "+syntax);
      switch (cmd) {
        case "help": return args.length ? usage("help") : state("help  pwd  ls [path]  cd [path]  cat <file>\ngrep <word> <file>  whoami  clear"+(mission?"\ngrep -c <word> <file>"+(independent?"":"  handoff"):"")+(independent?"\nhead [ -n N ] <file>  tail [ -n N ] <file>  wc -l <file>  grep -n <word> <file>":"")+"\nالأوامر محاكاة محلية فقط؛ لا توجد شبكة أو ملفات حقيقية.");
        case "whoami": return args.length ? usage("whoami") : state("student");
        case "pwd":
          if(args.length) return usage("pwd");
          tasks.add("pwd"); return state(cwd);
        case "ls": {
          if(args.length>1) return usage("ls [path]");
          const path=absolute(args[0]??".");
          if(!dirs.has(path)) return state("المجلد غير موجود: "+path);
          const prefix=path==="/" ? "/" : path+"/";
          const names=[...dirs,...files.keys()].filter(p=>p!==path&&p.startsWith(prefix)&&!p.slice(prefix.length).includes("/")).map(p=>p.slice(prefix.length)+(dirs.has(p)?"/":"")).sort();
          if(path===home) tasks.add("ls");
          return state(names.join("\n")||"(empty)");
        }
        case "cd": {
          if(args.length>1) return usage("cd [path]");
          const path=absolute(args[0]??"~");
          if(!dirs.has(path)) return state("المجلد غير موجود: "+path);
          cwd=path; if(cwd===home+"/lab") tasks.add("cd");
          return state();
        }
        case "cat": {
          if(args.length!==1) return usage("cat <file>");
          const path=absolute(args[0]);
          if(!files.has(path)) return state("الملف غير موجود: "+path);
          if(path===home+"/lab/README.txt") tasks.add("cat");
          if(mission&&path===home+"/lab/logs/auth.log")tasks.add("read-auth");
          markRead(path,files.get(path).split("\n"));
          return state(files.get(path));
        }
        case "head": case "tail": case "wc": {
          if(!independent)return state("أمر غير مدعوم: "+cmd);
          let path,n=10;
          if(cmd==="wc"){if(args.length!==2||args[0]!=="-l")return usage("wc -l <file>");path=absolute(args[1]);}
          else if(args.length===1)path=absolute(args[0]);
          else if(args.length===3&&args[0]==="-n"&&/^[1-9][0-9]?$/.test(args[1])){n=Number(args[1]);path=absolute(args[2]);}
          else return usage(cmd+" [-n N] <file>");
          if(!files.has(path))return state("الملف غير موجود: "+path);
          const rows=files.get(path).split("\n");
          if(cmd==="wc")return state(String(rows.length));
          const visible=cmd==="head"?rows.slice(0,n):rows.slice(-n);markRead(path,visible);return state(visible.join("\n"));
        }
        case "grep": {
          if(independent&&args.length===3&&args[0]==="-n"&&!args[1].startsWith("-")){
            const path=absolute(args[2]);if(!files.has(path))return state("الملف غير موجود: "+path);
            const rows=files.get(path).split("\n").map((row,i)=>({row,i})).filter(x=>x.row.includes(args[1]));
            markRead(path,rows);return state(rows.map(x=>(x.i+1)+":"+x.row).join("\n")||"لا توجد نتائج مطابقة.");
          }
          if(mission&&args.length===3&&args[0]==="-c"&&!args[1].startsWith("-")){
            const path=absolute(args[2]);
            if(!files.has(path))return state("الملف غير موجود: "+path);
            const count=files.get(path).split("\n").filter(row=>row.includes(args[1])).length;
            if(path===home+"/lab/logs/auth.log"&&args[1]==="FAILED")tasks.add("count-failed");
            return state(String(count));
          }
          if(args.length!==2||args[0].startsWith("-")) return usage("grep <word> <file> (literal, case-sensitive)");
          const path=absolute(args[1]);
          if(!files.has(path)) return state("الملف غير موجود: "+path);
          const result=files.get(path).split("\n").filter(row=>row.includes(args[0]));
          markRead(path,result);
          if(path===home+"/lab/logs/auth.log"&&args[0]==="FAILED") tasks.add("grep");
          if(mission&&path===home+"/lab/logs/auth.log"&&args[0]==="SUCCESS")tasks.add("find-success");
          return state(result.join("\n")||"لا توجد نتائج مطابقة.");
        }
        case "handoff":
          if(!mission||independent)return state("أمر غير مدعوم: handoff. استخدم help.");
          if(args.length)return usage("handoff");
          if(!["pwd","ls","cd","cat","grep","read-auth","count-failed","find-success"].every(id=>tasks.has(id)))return state("أكمل استخراج الأدلة أولًا. راجع قائمة المهمة.");
          tasks.add("handoff");
          return state("EVIDENCE SUMMARY / SYNTHETIC\nFAILED: 2 events (09:01, 09:02)\nSUCCESS: 1 event (09:03)\nالاستنتاج: فشلان ثم نجاح، وليس إثباتًا لاختراق.\nافتح رابط CyberTrace للتحقيق في حالتين مستقلتين تحملان النمط نفسه.");
        case "clear": return args.length ? usage("clear") : state("",true);
        default: return state("أمر غير مدعوم: "+cmd+". استخدم help.");
      }
    }
  };
}

/** Next learning task with a valid hint for the learner's current virtual directory. */
export function nextTerminalTask({cwd, completed}, {mission=false}={}) {
  const home = "/home/student", lab = home + "/lab";
  const done = new Set(completed);
  const tasks = [
    ["pwd", "حدد مسار العمل الحالي.", "pwd"],
    ["ls", "اعرض محتويات مجلد المستخدم.", cwd === home ? "ls" : "ls ~"],
    ["cd", "انتقل إلى مجلد التدريب lab.", cwd === home ? "cd lab" : "cd ~/lab"],
    ["cat", "اقرأ تعليمات المختبر.", cwd === lab ? "cat README.txt" : "cat ~/lab/README.txt"],
    ["grep", "استخرج محاولات الدخول الفاشلة من السجل.", cwd === lab ? "grep FAILED logs/auth.log" : "grep FAILED ~/lab/logs/auth.log"]
  ];
  if(mission)tasks.push(
    ["read-auth","اقرأ السجل كاملًا لفهم تسلسل الأحداث.",cwd===lab?"cat logs/auth.log":"cat ~/lab/logs/auth.log"],
    ["count-failed","احسب عدد المحاولات الفاشلة.",cwd===lab?"grep -c FAILED logs/auth.log":"grep -c FAILED ~/lab/logs/auth.log"],
    ["find-success","استخرج محاولة الدخول الناجحة.",cwd===lab?"grep SUCCESS logs/auth.log":"grep SUCCESS ~/lab/logs/auth.log"],
    ["handoff","جهّز ملخص الأدلة للانتقال إلى التحقيق.","handoff"]
  );
  return tasks.find(([id]) => !done.has(id)) ?? null;
}
