package dev.education.pilot;
import java.util.HashSet;
public final class CurriculumTest{
 public static void main(String[] args){
  if(Curriculum.LESSONS.length!=6||MobileContent.TAGS.length!=6||MobileContent.DESCRIPTIONS.length!=6||!MobileContent.WEBSITE.equals("https://blackboxlab.dev/"))throw new AssertionError("lesson metadata or website");
  HashSet<String> ids=new HashSet<>();
  for(Lesson lesson:Curriculum.LESSONS){
   if(!ids.add(lesson.id))throw new AssertionError("duplicate ID");
   int correct=0;for(int i=0;i<lesson.options.length;i++)if(lesson.correct(i))correct++;
   if(correct!=1||lesson.correct(-1)||lesson.correct(3)||lesson.rationale.trim().isEmpty())throw new AssertionError("invalid grading");
  }
  for(String id:new String[]{"scope","access","logs"})if(!ids.contains(id))throw new AssertionError("lost legacy progress key");
  GuidedLab g=new GuidedLab();
  if(g.submit(null)!=null||g.submit("pwd; ls")!=null||g.submit("invalid")!=null||g.step()!=0)throw new AssertionError("invalid action");
  for(int i=0;i<GuidedLab.EXPECTED.length;i++)if(!GuidedLab.OUTPUTS[i].equals(g.submit(GuidedLab.EXPECTED[i]))||g.step()!=i+1)throw new AssertionError("guided action");
  if(!g.complete()||g.submit("invalid")!=null)throw new AssertionError("completion");
  g.restore(-1);if(g.step()!=0)throw new AssertionError("restore bounds");
  g.restore(1);if(g.step()!=1)throw new AssertionError("restore step");
  System.out.println("PASS educational curriculum, fixed website, legacy progress keys and guided local lab");
 }
}
