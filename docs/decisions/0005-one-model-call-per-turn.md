# 5. One model call per turn

Scoring an answer and then asking the next question took two model calls in a row, and the candidate sat through both.

The evaluator now also writes the follow-up. Code works out beforehand what each possible score would lead to and puts
those branches in the prompt, so the model words the question but still does not choose the route. The next topic's
question is written after the response has been sent, while the candidate is answering, and saved in
`InterviewSession.preparedQuestion`.

Preparing is best effort. If it fails, is late, or is for another topic, the question is generated in the turn as
before. It does not touch `version`, so it cannot make an answer fail. The cost is that a prepared question has not
seen the answers given after it was written, and one is wasted when an interview ends early.
