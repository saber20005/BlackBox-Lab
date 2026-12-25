package dev.education.pilot;
final class Lesson {
 final String id,title,explanation,question,rationale;final String[] options;private final int answer;
 Lesson(String id,String title,String explanation,String question,String[] options,int answer,String rationale){
 if(id==null||!id.matches("[a-z]+")||title.trim().isEmpty()||explanation.trim().isEmpty()||question.trim().isEmpty()||rationale.trim().isEmpty()||options.length!=3||answer<0||answer>=options.length)throw new IllegalArgumentException("Invalid lesson");
 for(String option:options)if(option.trim().isEmpty())throw new IllegalArgumentException("Empty option");
 this.id=id;this.title=title;this.explanation=explanation;this.question=question;this.options=options.clone();this.answer=answer;this.rationale=rationale;
 }
 boolean correct(int choice){return choice>=0&&choice<options.length&&choice==answer;}
}
