package dev.education.pilot;
import java.util.ArrayList;
import java.util.Arrays;
final class Practice {
 private final ArrayList<Integer> selected=new ArrayList<>();
 boolean contains(int index){return selected.contains(index);}
 boolean add(int index){if(index<0||index>=MobileContent.EVENTS.length||contains(index))return false;selected.add(index);return true;}
 void undo(){if(!selected.isEmpty())selected.remove(selected.size()-1);}
 void clear(){selected.clear();}
 int[] snapshot(){int[] result=new int[selected.size()];for(int i=0;i<result.length;i++)result[i]=selected.get(i);return result;}
 void restore(int[] values){clear();if(values==null)return;for(int value:values){if(!add(value)){clear();return;}}}
 boolean complete(){return Arrays.equals(snapshot(),MobileContent.EXPECTED);}
}
