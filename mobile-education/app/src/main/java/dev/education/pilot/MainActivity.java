package dev.education.pilot;
import android.app.Activity;
import android.app.AlertDialog;
import android.os.Bundle;
import android.content.SharedPreferences;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.widget.*;
import android.graphics.Insets;

public final class MainActivity extends Activity {
 private static final int BG=0xff090f20, PANEL=0xff14243b, TEXT=0xffeaf2ff, MUTED=0xffb6c9e3, ACCENT=0xff8cbbff;
 private SharedPreferences prefs;
 private LinearLayout body;
 private ScrollView scroll;
 private int active=-1;
 private final Lesson[] lessons=Curriculum.LESSONS;
 @Override public void onCreate(Bundle state){
  super.onCreate(state);
  prefs=getSharedPreferences("education_progress_v1",MODE_PRIVATE);
  int lesson=state==null?-1:state.getInt("lesson",-1);
  if(lesson>=0 && lesson<lessons.length) showLesson(lesson);else showHome();
 }
 @Override protected void onSaveInstanceState(Bundle out){out.putInt("lesson",active);super.onSaveInstanceState(out);}
 private int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
 private GradientDrawable surface(int color){GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(14));return d;}
 private TextView label(String text,int sp,int color,boolean bold){
  TextView v=new TextView(this);v.setText(text);v.setTextSize(sp);v.setTextColor(color);v.setGravity(Gravity.START);
  v.setTextDirection(View.TEXT_DIRECTION_FIRST_STRONG);
  if(bold)v.setTypeface(Typeface.DEFAULT,Typeface.BOLD);
  v.setPadding(0,dp(5),0,dp(5));return v;
 }
 private void add(View v){LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.setMargins(0,0,0,dp(9));body.addView(v,p);}
 private Button button(String title,Runnable action){
  Button b=new Button(this);b.setText(title);b.setAllCaps(false);b.setTextSize(16);b.setTextColor(TEXT);b.setMinHeight(dp(52));b.setPadding(dp(12),dp(8),dp(12),dp(8));b.setBackground(surface(PANEL));b.setOnClickListener(v->action.run());return b;
 }
 private void layout(){
  scroll=new ScrollView(this);scroll.setFillViewport(true);scroll.setBackgroundColor(BG);scroll.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
  body=new LinearLayout(this);body.setOrientation(LinearLayout.VERTICAL);body.setPadding(dp(20),dp(12),dp(20),dp(12));body.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
  scroll.addView(body,new ScrollView.LayoutParams(-1,-2));setContentView(scroll);
  scroll.setOnApplyWindowInsetsListener((v,i)->{if(android.os.Build.VERSION.SDK_INT>=30){Insets s=i.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());v.setPadding(s.left,s.top,s.right,s.bottom);}else{v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());}return i;});scroll.requestApplyInsets();
 }
 private boolean done(Lesson l){return prefs.getBoolean(l.id,false);}
 private void showHome(){
  active=-1;layout();ImageView icon=new ImageView(this);icon.setImageResource(R.drawable.brand);icon.setContentDescription(getString(R.string.app_name));LinearLayout.LayoutParams ip=new LinearLayout.LayoutParams(dp(74),dp(74));ip.gravity=Gravity.START;body.addView(icon,ip);
  add(label(getString(R.string.app_name),28,ACCENT,true));add(label(Curriculum.SUBTITLE,16,TEXT,true));
  add(label("نسخة تعليمية تجريبية • تعمل دون اتصال • لا تحتاج حسابًا",14,MUTED,false));
  int n=0;for(Lesson l:lessons)if(done(l))n++;
  add(label("تقدمك المحلي: "+n+" / "+lessons.length,18,TEXT,true));ProgressBar p=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);p.setMax(lessons.length);p.setProgress(n);p.setContentDescription("التقدم "+n+" من "+lessons.length);add(p);
  for(int i=0;i<lessons.length;i++){final int index=i;add(button((done(lessons[i])?"✓  ":"○  ")+lessons[i].title,()->showLesson(index)));}
  add(label("الخصوصية: تُحفظ علامات إنجاز الدروس على جهازك فقط. لا تُجمع بيانات شخصية ولا تُرسل معلومات. النتائج للتعلم وليست شهادة معتمدة.",14,MUTED,false));
  add(button("مسح التقدم المحلي",()->new AlertDialog.Builder(this).setTitle("مسح التقدم؟").setMessage("ستُحذف علامات إنجاز الدروس من هذا التطبيق فقط.").setNegativeButton("إلغاء",null).setPositiveButton("مسح",(d,w)->{prefs.edit().clear().apply();showHome();}).show()));
 }
 private void showLesson(int index){
  active=index;layout();Lesson l=lessons[index];
  add(button("العودة إلى الدروس",this::showHome));add(label(l.title,25,ACCENT,true));add(label(l.explanation,18,TEXT,false));add(label("اختبر فهمك",21,ACCENT,true));add(label(l.question,17,TEXT,true));
  TextView feedback=label("",16,TEXT,true);feedback.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
  Button[] choices=new Button[l.options.length];
  for(int i=0;i<choices.length;i++){final int choice=i;choices[i]=button(l.options[i],()->{
    if(l.correct(choice)){prefs.edit().putBoolean(l.id,true).apply();feedback.setText("✓ إجابة صحيحة. "+l.rationale);for(Button b:choices)b.setEnabled(false);}
    else feedback.setText("حاول مرة أخرى. ارجع إلى شرح المفهوم قبل الاختيار.");
  });add(choices[i]);}
  add(feedback);add(label("سيناريو اصطناعي؛ لا تنفيذ لأوامر ولا اتصال بأنظمة حقيقية.",14,MUTED,false));
 }
}
