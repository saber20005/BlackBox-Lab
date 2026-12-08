export function createTerminal() {
  const dirs = new Set(["/","/home","/home/student","/home/student/lab","/home/student/lab/logs"]);
  const files = new Map([["/home/student/lab/README.txt","BLACKBOX fictional training lab\nRead logs/auth.log and find failed login events."],["/home/student/lab/logs/auth.log","09:01 demo login FAILED\n09:02 demo login FAILED\n09:03 demo login SUCCESS\n09:04 scheduled update OK"]]);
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
        case "help": return args.length ? usage("help") : state("help  pwd  ls [path]  cd [path]  cat <file>\ngrep <word> <file>  whoami  clear\nالأوامر محاكاة محلية فقط؛ لا توجد شبكة أو ملفات حقيقية.");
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
          return state(files.get(path));
        }
        case "grep": {
          if(args.length!==2||args[0].startsWith("-")) return usage("grep <word> <file> (literal, case-sensitive)");
          const path=absolute(args[1]);
          if(!files.has(path)) return state("الملف غير موجود: "+path);
          const result=files.get(path).split("\n").filter(row=>row.includes(args[0]));
          if(path===home+"/lab/logs/auth.log"&&args[0]==="FAILED") tasks.add("grep");
          return state(result.join("\n")||"لا توجد نتائج مطابقة.");
        }
        case "clear": return args.length ? usage("clear") : state("",true);
        default: return state("أمر غير مدعوم: "+cmd+". استخدم help.");
      }
    }
  };
}

/** Next learning task with a valid hint for the learner's current virtual directory. */
export function nextTerminalTask({cwd, completed}) {
  const home = "/home/student", lab = home + "/lab";
  const done = new Set(completed);
  const tasks = [
    ["pwd", "حدد مسار العمل الحالي.", "pwd"],
    ["ls", "اعرض محتويات مجلد المستخدم.", cwd === home ? "ls" : "ls ~"],
    ["cd", "انتقل إلى مجلد التدريب lab.", cwd === home ? "cd lab" : "cd ~/lab"],
    ["cat", "اقرأ تعليمات المختبر.", cwd === lab ? "cat README.txt" : "cat ~/lab/README.txt"],
    ["grep", "استخرج محاولات الدخول الفاشلة من السجل.", cwd === lab ? "grep FAILED logs/auth.log" : "grep FAILED ~/lab/logs/auth.log"]
  ];
  return tasks.find(([id]) => !done.has(id)) ?? null;
}
