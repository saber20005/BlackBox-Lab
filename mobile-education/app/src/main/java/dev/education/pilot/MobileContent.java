package dev.education.pilot;
final class MobileContent {
 static final String WEBSITE="https://blackboxlab.dev/";
 static final String LIBRARY="المختبرات";
 static final String TRACK="مسار أساسيات الأمن السيبراني";
 static final String HERO="تعلّم. طبّق. وثّق.";
 static final String INTRO="ابدأ بأساسيات الدفاع وتحليل السجلات داخل بيئة تعليمية معزولة.";
 static final String TITLE="مختبر فرز السجلات";
 static final String BRIEF="راجع الأحداث الاصطناعية. أضف فقط محاولات الدخول الفاشلة بترتيب وقوعها، ثم راجع النتيجة.";
 static final String REASON="الحدثان E01 وE02 يمثلان محاولتين فاشلتين. لا يثبت ذلك وقوع اختراق.";
 static final String[] TAGS={"النطاق والأخلاقيات","الهوية والصلاحيات","تحليل السجلات","أساسيات Linux","سلامة الملفات","الاستجابة الدفاعية"};
 static final String[] DESCRIPTIONS={"تحديد نطاق العمل المصرح به","تطبيق مبدأ أقل صلاحية","قراءة الأحداث واستخلاص الوقائع","التنقل في طرفية اصطناعية","مقارنة بصمات المحتوى","اختيار إجراء دفاعي مصرح به"};
 static final String[] EVENTS={"09:01  •  E01  •  دخول فاشل","09:03  •  E03  •  دخول ناجح","09:02  •  E02  •  دخول فاشل","09:04  •  E04  •  تحديث مجدول"};
 static final int[] EXPECTED={0,2};
}

// Fixed local lesson actions; no system execution, file IO or network.
final class GuidedLab {
 static final String TITLE="مختبر Linux التفاعلي",BRIEF="نفّذ مهامًا في طرفية اصطناعية؛ لا تُشغّل أوامر حقيقية.";
 static final String[] PROMPTS={"اعرض مسار العمل الحالي باستخدام pwd.","اعرض محتويات المجلد باستخدام ls.","اقرأ الدليل باستخدام cat README.txt."},EXPECTED={"pwd","ls","cat README.txt"},OUTPUTS={"/home/student/lab","README.txt   logs/","Training lab: synthetic data only."};
 private int step;
 int step(){return step;}
 boolean complete(){return step==EXPECTED.length;}
 void restore(int value){step=value>=0&&value<=EXPECTED.length?value:0;}
 String submit(String input){if(complete()||input==null||input.length()>80||!EXPECTED[step].equals(input.trim()))return null;return OUTPUTS[step++];}
}
