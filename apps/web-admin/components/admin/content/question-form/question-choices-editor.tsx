import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Plus, Trash2 } from 'lucide-react';

export type DraftChoice = { label: string; content: string; isCorrect?: boolean };

interface QuestionChoicesEditorProps {
  choices: DraftChoice[];
  setChoices: React.Dispatch<React.SetStateAction<DraftChoice[]>>;
  errors: Record<string, string>;
  isPart1: boolean;
}

const AVAILABLE_LABELS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

export function QuestionChoicesEditor({ choices, setChoices, errors, isPart1 }: QuestionChoicesEditorProps) {
  const handleAddChoice = () => {
    if (choices.length >= 8) return;
    const nextLabel = AVAILABLE_LABELS[choices.length];
    setChoices([...choices, { label: nextLabel, content: '' }]);
  };

  const handleRemoveChoice = (indexToRemove: number) => {
    if (choices.length <= 2) return;
    const newChoices = choices.filter((_, idx) => idx !== indexToRemove);
    const reorderedChoices = newChoices.map((choice, idx) => ({
      ...choice,
      label: AVAILABLE_LABELS[idx]
    }));
    setChoices(reorderedChoices);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-100">
        <h4 className="text-sm font-semibold text-slate-700">Các lựa chọn đáp án</h4>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleAddChoice}
          disabled={choices.length >= 8}
          className="h-8 text-xs bg-slate-50 border-slate-200 text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5 mr-1" /> Thêm đáp án
        </Button>
      </div>
      
      {errors['choices'] && <p className="text-xs text-rose-500 font-medium mb-3">{errors['choices']}</p>}
      
      <div className="space-y-4">
        {choices.map((choice, idx) => (
          <div key={idx} className="flex gap-4 p-4 rounded-lg bg-slate-50 border border-slate-200">
            {/* Correct marker */}
            <div className="flex flex-col items-center gap-2 pt-2">
              <Label className="text-xs font-semibold text-slate-500">Đúng</Label>
              <Checkbox
                checked={choice.isCorrect || false}
                onCheckedChange={() => {
                  const newChoices = [...choices];
                  newChoices.forEach(c => c.isCorrect = false);
                  newChoices[idx].isCorrect = true;
                  setChoices(newChoices);
                }}
                className={`h-5 w-5 rounded-full cursor-pointer ${choice.isCorrect ? 'border-emerald-500 bg-emerald-500 data-[state=checked]:bg-emerald-500 data-[state=checked]:text-white' : 'border-slate-300'}`}
              />
            </div>
            {/* Choice Content */}
            <div className="flex-1 space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-slate-700 font-bold">Đáp án {choice.label}</Label>
                {choices.length > 2 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleRemoveChoice(idx)}
                    className="h-6 px-2 text-rose-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
              <div className={errors[`choice-${idx}`] ? 'ring-2 ring-rose-500 ring-offset-2 rounded-md' : ''}>
                <Input
                  value={choice.content}
                  onChange={(e) => {
                    const newChoices = [...choices];
                    newChoices[idx].content = e.target.value;
                    setChoices(newChoices);
                  }}
                  className="w-full bg-white border-slate-200"
                  placeholder={isPart1 ? `Mô tả cho đáp án ${choice.label} (sẽ được ẩn khi thi)...` : `Nhập nội dung đáp án ${choice.label}...`}
                />
              </div>
              {errors[`choice-${idx}`] && <p className="text-xs text-rose-500 font-medium">{errors[`choice-${idx}`]}</p>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
