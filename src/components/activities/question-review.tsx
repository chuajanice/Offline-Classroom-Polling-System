import { CircleCheck } from "lucide-react";
import type { ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { QuestionDto } from "@/lib/dto-types";

export function QuestionReview({ questions, children }: { questions: QuestionDto[]; children?: ReactNode }) {
  return (
    <section aria-labelledby="questions-review" className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 id="questions-review" className="text-lg font-semibold">Questions ({questions.length})</h2>
        {children}
      </div>
      {questions.length === 0 ? (
        <p className="text-sm text-muted-foreground">No questions yet.</p>
      ) : (
        questions.map((question) => (
          <Card key={question.id} size="sm">
            <CardHeader>
              <CardTitle className="text-base">{question.position}. {question.questionText}</CardTitle>
              <CardDescription>{question.points} {question.points === 1 ? "point" : "points"}</CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="space-y-1 text-sm">
                {question.choices.map((choice) => (
                  <li key={choice.id} className={choice.isCorrect ? "font-medium text-emerald-700" : "text-muted-foreground"}>
                    {String.fromCharCode(64 + choice.position)}. {choice.choiceText || <em>(empty)</em>}
                    {choice.isCorrect && (
                      <span className="ml-2 inline-flex items-center gap-1 align-middle text-xs">
                        <CircleCheck aria-hidden="true" className="size-3.5" />
                        correct answer
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ))
      )}
    </section>
  );
}
