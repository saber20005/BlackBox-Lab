package dev.education.pilot;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.SharedPreferences;
import android.content.res.ColorStateList;
import android.graphics.Insets;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.os.Bundle;
import android.view.Gravity;
import android.view.KeyEvent;
import android.os.Build;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;
import android.view.View;
import android.view.WindowInsets;
import android.widget.*;

public final class MainActivity extends Activity {
 private static final int BG=0xff090f20, CARD=0xff14243b, BORDER=0xff2a405d, TEXT=0xffeaf2ff, MUTED=0xffb6c9e3, ACCENT=0xff8cbbff, GOOD=0xff8fe5bb;
 private static final int HOME=0, LIBRARY=1, PROGRESS=2, SETTINGS=3, LESSON=4, PRACTICE=5;
 private static final String PRACTICE_KEY="practice_complete_v2";
 private final Lesson[] lessons=Curriculum.LESSONS;
 private SharedPreferences prefs;
 private LinearLayout body;
 private int screen=HOME, active=-1;
 private Practice attempt=new Practice();
 @Override public void onCreate(Bundle saved){
  super.onCreate(saved);
  prefs=getSharedPreferences("education_progress_v1",MODE_PRIVATE);
  int dest=saved==null?HOME:saved.getInt("screen",HOME);
  int index=saved==null?-1:saved.getInt("lesson",-1);
  if(dest==LESSON&&index>=0&&index<lessons.length)showLesson(index);
  else if(dest==PRACTICE){if(saved!=null)attempt.restore(saved.getIntArray("sequence"));showPractice();}
  else showTab(dest>=HOME&&dest<=SETTINGS?dest:HOME);
 }
 @Override protected void onSaveInstanceState(Bundle out){
  out.putInt("screen",screen);out.putInt("lesson",active);out.putIntArray("sequence",attempt.snapshot());super.onSaveInstanceState(out);
 }
 private void navigateBack(){if(screen!=HOME)showTab(screen>=LESSON?LIBRARY:HOME);}
 // Modern system gestures and three-button navigation use the platform dispatcher.
 private BackRegistration backRegistration;
 @android.annotation.TargetApi(33)
 private static final class BackRegistration {
  private final OnBackInvokedDispatcher dispatcher;
  private final OnBackInvokedCallback callback;
  BackRegistration(Activity activity,Runnable action){
   dispatcher=activity.getOnBackInvokedDispatcher();callback=action::run;
   dispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT,callback);
  }
  void close(){dispatcher.unregisterOnBackInvokedCallback(callback);}
 }
 private void updateBackRegistration(){
  if(Build.VERSION.SDK_INT>=33){
   if(screen!=HOME && backRegistration==null)backRegistration=new BackRegistration(this,this::navigateBack);
   else if(screen==HOME && backRegistration!=null){backRegistration.close();backRegistration=null;}
  }
 }
 // Key handling is confined to pre-Android 13, where the dispatcher does not exist.
 @Override public boolean onKeyUp(int keyCode,KeyEvent event){
  if(Build.VERSION.SDK_INT<33 && keyCode==KeyEvent.KEYCODE_BACK && screen!=HOME && event.isTracking() && !event.isCanceled()){
   navigateBack();return true;
  }
  return super.onKeyUp(keyCode,event);
 }
 @Override protected void onDestroy(){
  if(Build.VERSION.SDK_INT>=33 && backRegistration!=null){backRegistration.close();backRegistration=null;}
  super.onDestroy();
 }
 private int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
 private GradientDrawable surface(int color,int radius,boolean outline){
  GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(radius));if(outline)d.setStroke(dp(1),BORDER);return d;
 }
 private LinearLayout column(){LinearLayout l=new LinearLayout(this);l.setOrientation(LinearLayout.VERTICAL);l.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);return l;}
 private TextView label(String value,int sp,int color,boolean bold){
  TextView v=new TextView(this);v.setText(value);v.setTextSize(sp);v.setTextColor(color);
  v.setGravity(Gravity.START);v.setTextDirection(View.TEXT_DIRECTION_FIRST_STRONG);
  v.setPadding(0,dp(3),0,dp(3));v.setLineSpacing(dp(2),1);
  if(bold)v.setTypeface(Typeface.DEFAULT,Typeface.BOLD);return v;
 }
 private void add(LinearLayout parent,View v,int margin){
  LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.setMargins(0,0,0,dp(margin));parent.addView(v,p);
 }
 private void add(View v){add(body,v,12);}
 private LinearLayout card(LinearLayout parent){
  LinearLayout l=column();l.setBackground(surface(CARD,16,true));l.setPadding(dp(16),dp(12),dp(16),dp(12));add(parent,l,12);return l;
 }
 private Button button(String title,Runnable action,boolean primary){
  Button b=new Button(this);b.setText(title);b.setAllCaps(false);b.setTextSize(15);b.setTextColor(primary?BG:TEXT);b.setMinHeight(dp(48));
  b.setPadding(dp(10),dp(8),dp(10),dp(8));b.setGravity(Gravity.CENTER);b.setTextDirection(View.TEXT_DIRECTION_FIRST_STRONG);
  b.setBackground(new RippleDrawable(ColorStateList.valueOf(0x337caaff),surface(primary?ACCENT:CARD,12,!primary),null));b.setOnClickListener(v->action.run());return b;
 }
 private void frame(int destination){
  screen=destination;
  updateBackRegistration();
  LinearLayout root=column();root.setBackgroundColor(BG);
  ScrollView scroll=new ScrollView(this);scroll.setFillViewport(true);scroll.setClipToPadding(false);
  body=column();body.setPadding(dp(16),dp(10),dp(16),dp(16));
  scroll.addView(body,new ScrollView.LayoutParams(-1,-2));root.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
  if(destination<=SETTINGS){
   LinearLayout nav=new LinearLayout(this);nav.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);nav.setGravity(Gravity.CENTER);nav.setBackground(surface(CARD,0,true));nav.setPadding(dp(4),dp(6),dp(4),dp(6));
   String[] titles={"الرئيسية",MobileContent.LIBRARY,"تقدّمي","الإعدادات"};
   for(int i=0;i<titles.length;i++){final int tab=i;Button b=button(titles[i],()->showTab(tab),destination==i);b.setTextSize(12);b.setPadding(dp(3),dp(6),dp(3),dp(6));b.setSelected(destination==i);LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(0,-2,1);p.setMargins(dp(2),0,dp(2),0);nav.addView(b,p);}
   root.addView(nav,new LinearLayout.LayoutParams(-1,-2));
  }
  setContentView(root);
  root.setOnApplyWindowInsetsListener((v,i)->{if(android.os.Build.VERSION.SDK_INT>=30){Insets s=i.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());v.setPadding(s.left,s.top,s.right,s.bottom);}else{v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());}return i;});root.requestApplyInsets();
 }
 private void header(){
  LinearLayout row=new LinearLayout(this);row.setGravity(Gravity.CENTER_VERTICAL);row.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
  ImageView icon=new ImageView(this);icon.setImageResource(R.drawable.brand);icon.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);icon.setScaleType(ImageView.ScaleType.FIT_CENTER);row.addView(icon,new LinearLayout.LayoutParams(dp(56),dp(56)));
  LinearLayout titles=column();titles.setPaddingRelative(dp(10),0,0,0);
  TextView name=label(getString(R.string.app_name),23,ACCENT,true);name.setTextDirection(View.TEXT_DIRECTION_LTR);name.setGravity(Gravity.RIGHT);add(titles,name,0);
  add(titles,label("منصة تعليمية · دون اتصال",12,MUTED,false),0);
  row.addView(titles,new LinearLayout.LayoutParams(0,-2,1));add(row);
 }
 private boolean done(Lesson l){return prefs.getBoolean(l.id,false);}
 private boolean practiceDone(){return prefs.getBoolean(PRACTICE_KEY,false);}
 private int completed(){int count=0;for(Lesson l:lessons)if(done(l))count++;return count;}
 private int nextLesson(){for(int i=0;i<lessons.length;i++)if(!done(lessons[i]))return i;return -1;}
 private void progressCard(){
  LinearLayout c=card(body);add(c,label("تقدّم المسار",15,MUTED,true),2);
  int n=completed();
  add(c,label("أنجزت "+n+" من "+lessons.length+" دروس",20,TEXT,true),6);
  ProgressBar p=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);p.setMax(lessons.length);p.setProgress(n);p.setProgressTintList(ColorStateList.valueOf(ACCENT));p.setContentDescription("أنجزت "+n+" من "+lessons.length+" دروس");add(c,p,4);
  add(c,label(practiceDone()?"✓ أنهيت التمرين العملي":"تمرين عملي واحد متاح",13,practiceDone()?GOOD:MUTED,false),0);
 }
 private void lessonCard(int index){
  Lesson lesson=lessons[index];LinearLayout c=card(body);
  add(c,label(MobileContent.TAGS[index]+"  ·  مبتدئ",12,ACCENT,true),4);
  add(c,label(lesson.title,19,TEXT,true),3);add(c,label(MobileContent.DESCRIPTIONS[index],14,MUTED,false),8);
  add(c,button(done(lesson)?"✓  مراجعة الدرس":"ابدأ الدرس",()->showLesson(index),false),0);
 }
 private void practiceCard(){
  LinearLayout c=card(body);add(c,label("تطبيق عملي  ·  محاكاة معزولة",12,ACCENT,true),4);
  add(c,label(MobileContent.TITLE,19,TEXT,true),4);add(c,label(MobileContent.BRIEF,14,MUTED,false),8);
  add(c,button(practiceDone()?"✓  إعادة التمرين":"ابدأ المحاكاة",()->{attempt=new Practice();showPractice();},true),0);
 }
 private void showTab(int tab){
  active=-1;frame(tab);header();
  if(tab==HOME){
   LinearLayout c=card(body);add(c,label(MobileContent.HERO,22,TEXT,true),4);add(c,label(MobileContent.INTRO,15,MUTED,false),8);
   int next=nextLesson();add(c,button(next>=0?"أكمل تدريبك":"راجع التمرين العملي",()->{if(next>=0)showLesson(next);else{attempt=new Practice();showPractice();}},true),0);
   progressCard();add(label("التدريب المقترح",18,TEXT,true));practiceCard();
   add(button("استعرض كل "+MobileContent.LIBRARY,()->showTab(LIBRARY),false));
  }else if(tab==LIBRARY){
   add(label(MobileContent.TRACK,22,TEXT,true));add(label("ثلاثة دروس تأسيسية وتمرين تطبيقي مستقل",14,MUTED,false));for(int i=0;i<lessons.length;i++)lessonCard(i);practiceCard();
  }else if(tab==PROGRESS){
   add(label("إنجازاتي",22,TEXT,true));progressCard();
   for(int i=0;i<lessons.length;i++){LinearLayout c=card(body);add(c,label(lessons[i].title,16,TEXT,true),2);add(c,label(done(lessons[i])?"مكتمل ✓":"لم يكتمل بعد",14,done(lessons[i])?GOOD:MUTED,false),0);}
   add(label("إنجازات محلية للتدريب، وليست شهادات معتمدة.",14,MUTED,false));
  }else{
   add(label("الإعدادات والخصوصية",22,TEXT,true));
   LinearLayout c=card(body);add(c,label("حفظ البيانات",18,TEXT,true),4);add(c,label("يُحفظ تقدمك على هذا الجهاز فقط. لا تُجمع بيانات شخصية ولا تُرسل معلومات. لا توجد حسابات أو اتصال بالشبكة في هذه النسخة.",15,MUTED,false),8);
   add(c,button("مسح التقدم المحلي",()->new AlertDialog.Builder(this).setTitle("مسح التقدم؟").setMessage("سيُحذف تقدم الدروس والتمرين من هذا التطبيق فقط.").setNegativeButton("إلغاء",null).setPositiveButton("مسح",(d,w)->{prefs.edit().clear().apply();attempt=new Practice();showTab(SETTINGS);}).show(),false),0);
   LinearLayout a=card(body);add(a,label("عن التطبيق",18,TEXT,true),4);add(a,label("الإصدار التجريبي 0.2.0 · تعليم عربي · محاكاة اصطناعية",14,MUTED,false),0);
  }
 }
 private void showLesson(int index){
  active=index;frame(LESSON);Lesson l=lessons[index];
  add(button("العودة إلى "+MobileContent.LIBRARY,()->showTab(LIBRARY),false));
  add(label("درس "+(index+1)+" من "+lessons.length,13,ACCENT,true));add(label(l.title,23,TEXT,true));
  LinearLayout concept=card(body);add(concept,label("المفهوم",16,ACCENT,true),4);add(concept,label(l.explanation,17,TEXT,false),0);
  LinearLayout quiz=card(body);add(quiz,label("اختبر فهمك",18,TEXT,true),4);add(quiz,label(l.question,16,TEXT,false),8);
  TextView feedback=label("",15,TEXT,true);feedback.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
  Button[] choices=new Button[l.options.length];
  Button next=button(index+1<lessons.length?"الدرس التالي":"الانتقال إلى التمرين",()->{if(index+1<lessons.length)showLesson(index+1);else{attempt=new Practice();showPractice();}},true);
  next.setVisibility(View.GONE);
  for(int i=0;i<choices.length;i++){final int choice=i;choices[i]=button(l.options[i],()->{
   if(l.correct(choice)){prefs.edit().putBoolean(l.id,true).apply();feedback.setText("✓ "+l.rationale);feedback.setTextColor(GOOD);for(Button b:choices)b.setEnabled(false);next.setVisibility(View.VISIBLE);}
   else{feedback.setText("حاول مرة أخرى بعد مراجعة شرح المفهوم.");feedback.setTextColor(ACCENT);}
  },false);add(quiz,choices[i],8);}
  add(quiz,feedback,6);add(quiz,next,0);add(label("تدريب اصطناعي، دون اتصال بأنظمة حقيقية.",13,MUTED,false));
 }
 private void showPractice(){
  active=-1;frame(PRACTICE);add(button("العودة إلى "+MobileContent.LIBRARY,()->showTab(LIBRARY),false));
  add(label("محاكاة عملية · بيانات خيالية",12,ACCENT,true));add(label(MobileContent.TITLE,22,TEXT,true));add(label(MobileContent.BRIEF,15,MUTED,false));
  LinearLayout events=card(body);add(events,label("الأحداث المتاحة",16,TEXT,true),5);
  LinearLayout sequence=card(body);add(sequence,label("اختياراتك بالترتيب",16,TEXT,true),5);
  TextView selected=label("",15,TEXT,false);selected.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);add(sequence,selected,4);
  TextView feedback=label("",15,ACCENT,true);feedback.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
  Button[] actions=new Button[MobileContent.EVENTS.length];Button check=button("راجع النتيجة",()->{
   if(attempt.complete()){prefs.edit().putBoolean(PRACTICE_KEY,true).apply();feedback.setText("✓ "+MobileContent.REASON);feedback.setTextColor(GOOD);}
   else{feedback.setText("راجع ترتيب الأحداث ونوعها ثم حاول مجددًا.");feedback.setTextColor(ACCENT);}
  },true);
  Runnable refresh=()->{StringBuilder list=new StringBuilder();int[] current=attempt.snapshot();for(int i=0;i<current.length;i++){if(i>0)list.append("\n");list.append(i+1).append(". ").append(MobileContent.EVENTS[current[i]]);}selected.setText(current.length==0?"لم تُضف أي حدث بعد.":list.toString());for(int i=0;i<actions.length;i++)actions[i].setEnabled(!attempt.contains(i));check.setEnabled(current.length>0);};
  for(int i=0;i<actions.length;i++){final int event=i;actions[i]=button(MobileContent.EVENTS[i],()->{attempt.add(event);feedback.setText("");refresh.run();},false);add(events,actions[i],6);}
  add(sequence,button("تراجع عن آخر اختيار",()->{attempt.undo();feedback.setText("");refresh.run();},false),6);
  add(sequence,button("إعادة الاختيارات",()->{attempt.clear();feedback.setText("");refresh.run();},false),0);
  add(check);add(feedback);refresh.run();
 }
}
