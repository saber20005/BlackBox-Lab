package dev.education.pilot;
public final class PracticeTest {
 public static void main(String[] args){
  Practice p=new Practice();
  if(p.complete()||p.add(-1)||p.add(MobileContent.EVENTS.length))throw new AssertionError("invalid input");
  int[] answer=MobileContent.EXPECTED;
  for(int value:answer){if(!p.add(value)||p.add(value))throw new AssertionError("duplicate event");}
  if(!p.complete())throw new AssertionError("correct answer rejected");
  p.undo();if(p.complete())throw new AssertionError("partial answer accepted");
  p.restore(answer);if(!p.complete())throw new AssertionError("restore failed");
  p.restore(new int[]{answer[0],answer[0]});if(p.snapshot().length!=0)throw new AssertionError("duplicate restore");
  for(int i=answer.length-1;i>=0;i--)p.add(answer[i]);
  if(p.complete())throw new AssertionError("reversed order accepted");
  p.clear();if(p.snapshot().length!=0)throw new AssertionError("reset failed");
  System.out.println("PASS practical exercise: bounds, duplicates, exact order, partial rejection, undo, restore, reset");
 }
}
