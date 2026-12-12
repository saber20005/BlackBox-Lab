export function createTerminal({mission=false,independent=false}={}) {
  const dirs = new Set(["/","/home","/home/student","/home/student/lab","/home/student/lab/logs"]);
  const files = new Map([["/home/student/lab/README.txt","BLACKBOX fictional training lab\nRead logs/auth.log and find failed login events."],["/home/student/lab/logs/auth.log","09:01 demo login FAILED\n09:02 demo login FAILED\n09:03 demo login SUCCESS\n09:04 scheduled update OK"]]);
  if(mission){
    files.set("/home/student/lab/README.txt","BLACKBOX SOC mission (synthetic)\nFind the failed login events, count them and identify the subsequent successful login.\nRead the complete auth.log before preparing the handoff.");
  }
  if(independent){
    files.set("/home/student/lab/README.txt","Synthetic training environment. Review the available evidence and write your own findings. No real system access.");
    // Match the first CyberTrace DEC23 case; the context record is investigated there.
    files.set("/home/student/lab/logs/auth.log","09:01 demo login FAILED src=192.0.2.10\n09:02 demo login FAILED src=192.0.2.10\n09:03 demo login SUCCESS src=192.0.2.10");
  }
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
  const state = (output="",clear=false) => ({output,clear,cwd,completed:[...tasks]});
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
        case "help": return args.length ? usage("help") : state("help  pwd  ls [path]  cd [path]  cat <file>\ngrep <word> <file>  whoami  clear"+(mission?"\ngrep -c <word> <file>"+(independent?"":"  handoff"):"")+"\nالأوامر محاكاة محلية فقط؛ لا توجد شبكة أو ملفات حقيقية.");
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
          return state(files.get(path));
        }
        case "grep": {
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
