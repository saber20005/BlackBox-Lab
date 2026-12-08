package dev.education.pilot;
import java.util.HashSet;
public final class CurriculumTest{
 public static void main(String[] args){
  if(Curriculum.LESSONS.length!=3)throw new AssertionError("lesson count");
  HashSet<String> ids=new HashSet<>();
  for(Lesson lesson:Curriculum.LESSONS){
   if(!ids.add(lesson.id))throw new AssertionError("duplicate ID");
   int correct=0;for(int i=0;i<lesson.options.length;i++)if(lesson.correct(i))correct++;
   if(correct!=1||lesson.correct(-1)||lesson.correct(3)||lesson.rationale.trim().isEmpty())throw new AssertionError("invalid grading");
  }
  System.out.println("PASS educational curriculum, one answer per lesson, invalid choices rejected");
 }
}
