import React from 'react';
import { Plus, Edit2, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

export interface PassageQuestionsListProps {
  questions: any[];
  part: any;
  onAddQuestion: () => void;
  onEditQuestion: (id: string) => void;
  onDeleteQuestion: (id: string) => void;
  onBackToPassage: () => void;
  onFinish: () => void;
  onCancelAndDeletePassage?: () => void;
  isNewlyCreatedDraft?: boolean;
}

export function PassageQuestionsList({
  questions,
  part,
  onAddQuestion,
  onEditQuestion,
  onDeleteQuestion,
  onBackToPassage,
  onFinish,
  onCancelAndDeletePassage,
  isNewlyCreatedDraft,
}: PassageQuestionsListProps) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
        <div>
          <h3 className="font-semibold text-slate-800">Bộ câu hỏi ({questions.length})</h3>
          <p className="text-xs text-slate-500 mt-1">Quản lý các câu hỏi thuộc passage này.</p>
        </div>
        <Button
          onClick={onAddQuestion}
          className="bg-indigo-600 hover:bg-indigo-700 text-white text-sm h-8 px-3"
        >
          <Plus className="size-4 mr-1" />
          Thêm câu hỏi
        </Button>
      </div>

      <div className="p-0">
        {questions.length === 0 ? (
          <div className="p-10 text-center text-slate-500">Chưa có câu hỏi nào.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {questions.map((q, i) => {
              // extract plain text from content if it's rich text (has html tags)
              const plainTextContent = q.content
                ? q.content.replace(/<[^>]+>/g, '').substring(0, 100)
                : 'Chưa có nội dung';
              const isPart6 = part?.code === 'P6';
              const choices = q.choices || [];
              const correctChoice = choices.find((c: any) => c.isCorrect);

              return (
                <div
                  key={q.id}
                  className="p-4 hover:bg-slate-50 transition-colors flex items-start justify-between group"
                >
                  <div className="flex-1 min-w-0 pr-4">
                    <p className="text-sm font-medium text-slate-900 mb-1">
                      Câu {i + 1}: {plainTextContent}
                    </p>
                    {q.translation && (
                      <p className="text-[13px] text-emerald-700 italic mb-2 line-clamp-2 bg-emerald-50 p-1.5 rounded border border-emerald-100">
                        {q.translation.replace(/<[^>]+>/g, '')}
                      </p>
                    )}

                    {!isPart6 && choices.length > 0 && (
                      <div className="flex gap-2 text-xs text-slate-500 mb-2 mt-2">
                        {choices.map((c: any) => (
                          <div
                            key={c.label}
                            className={c.isCorrect ? 'font-semibold text-emerald-600' : ''}
                          >
                            {c.label}. {c.content}
                          </div>
                        ))}
                      </div>
                    )}

                    {isPart6 && correctChoice && (
                      <div className="text-xs text-slate-600 mb-2 pl-2 border-l-2 border-emerald-200">
                        Đáp án:{' '}
                        <span className="font-semibold text-emerald-600">
                          {correctChoice.label} - {correctChoice.content}
                        </span>
                      </div>
                    )}

                    <div className="flex gap-2 mt-1">
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full border ${
                          q.difficulty === 'easy'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : q.difficulty === 'hard'
                            ? 'bg-rose-50 border-rose-200 text-rose-700'
                            : 'bg-amber-50 border-amber-200 text-amber-700'
                        }`}
                      >
                        {q.difficulty}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full border bg-slate-100 text-slate-600">
                        {choices.length || 4} lựa chọn
                      </span>
                      {q.questionType?.name && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full border bg-indigo-50 border-indigo-100 text-indigo-600">
                          {q.questionType.name}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity mt-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => onEditQuestion(q.id)}
                      className="h-8 w-8 text-blue-600 hover:bg-blue-50"
                    >
                      <Edit2 className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => onDeleteQuestion(q.id)}
                      className="h-8 w-8 text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="px-5 py-4 border-t border-slate-100 bg-slate-50/50 flex flex-wrap gap-3 justify-between items-center">
        <div className="flex gap-3">
          <Button
            variant="ghost"
            onClick={onBackToPassage}
            className="text-slate-600 hover:bg-slate-100 h-9"
          >
            Quay lại chỉnh sửa Passage
          </Button>
          {isNewlyCreatedDraft && onCancelAndDeletePassage && questions.length === 0 && (
            <Button
              variant="outline"
              onClick={onCancelAndDeletePassage}
              className="text-rose-600 border-rose-200 hover:bg-rose-50 hover:text-rose-700 h-9"
            >
              Hủy và Xóa Passage
            </Button>
          )}
        </div>
        <Button
          onClick={onFinish}
          className="bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 shadow-sm h-9"
        >
          Hoàn tất
        </Button>
      </div>
    </div>
  );
}
