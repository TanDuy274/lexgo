'use client';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';

interface TaxonomyItem {
  id: number;
  name: string;
}

interface TaxonomySelectorProps {
  questionFormats: TaxonomyItem[];
  grammarTopics: TaxonomyItem[];
  vocabTopics: TaxonomyItem[];
  selectedFormatIds: number[];
  selectedGrammarIds: number[];
  selectedVocabIds: number[];
  onToggleFormat: (id: number) => void;
  onToggleGrammar: (id: number) => void;
  onToggleVocab: (id: number) => void;
  qfSearch: string;
  gtSearch: string;
  vtSearch: string;
  onQfSearchChange: (v: string) => void;
  onGtSearchChange: (v: string) => void;
  onVtSearchChange: (v: string) => void;
  disabled?: boolean;
}

function TaxonomyColumn({
  label,
  items,
  selectedIds,
  searchValue,
  onSearchChange,
  onToggle,
  disabled,
}: {
  label: string;
  items: TaxonomyItem[];
  selectedIds: number[];
  searchValue: string;
  onSearchChange: (v: string) => void;
  onToggle: (id: number) => void;
  disabled?: boolean;
}) {
  const filtered = items.filter((t) =>
    t.name.toLowerCase().includes(searchValue.toLowerCase())
  );

  return (
    <div className="space-y-3 bg-slate-50 p-4 rounded-lg border border-slate-100 flex flex-col">
      <Label className="text-slate-800 font-medium border-b border-slate-200 pb-2">{label}</Label>
      <Input
        placeholder={`Tìm ${label.toLowerCase()}...`}
        value={searchValue}
        onChange={(e) => onSearchChange(e.target.value)}
        className="h-8 text-xs bg-white"
        disabled={disabled}
      />
      <div
        className="flex flex-col gap-2.5 overflow-y-auto pr-1 flex-1"
        style={{ maxHeight: '200px' }}
      >
        {filtered.map((item) => (
          <div key={item.id} className="flex items-start space-x-2">
            <Checkbox
              id={`tax-${label}-${item.id}`}
              checked={selectedIds.includes(item.id)}
              onCheckedChange={() => onToggle(item.id)}
              className="mt-0.5"
              disabled={disabled}
            />
            <label
              htmlFor={`tax-${label}-${item.id}`}
              className="text-sm text-slate-600 leading-snug cursor-pointer"
            >
              {item.name}
            </label>
          </div>
        ))}
        {filtered.length === 0 && (
          <span className="text-xs text-slate-400">Không tìm thấy</span>
        )}
      </div>
    </div>
  );
}

export function TaxonomySelector({
  questionFormats,
  grammarTopics,
  vocabTopics,
  selectedFormatIds,
  selectedGrammarIds,
  selectedVocabIds,
  onToggleFormat,
  onToggleGrammar,
  onToggleVocab,
  qfSearch,
  gtSearch,
  vtSearch,
  onQfSearchChange,
  onGtSearchChange,
  onVtSearchChange,
  disabled,
}: TaxonomySelectorProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t border-slate-100">
      <TaxonomyColumn
        label="Định dạng câu hỏi"
        items={questionFormats}
        selectedIds={selectedFormatIds}
        searchValue={qfSearch}
        onSearchChange={onQfSearchChange}
        onToggle={onToggleFormat}
        disabled={disabled}
      />
      <TaxonomyColumn
        label="Ngữ pháp"
        items={grammarTopics}
        selectedIds={selectedGrammarIds}
        searchValue={gtSearch}
        onSearchChange={onGtSearchChange}
        onToggle={onToggleGrammar}
        disabled={disabled}
      />
      <TaxonomyColumn
        label="Từ vựng"
        items={vocabTopics}
        selectedIds={selectedVocabIds}
        searchValue={vtSearch}
        onSearchChange={onVtSearchChange}
        onToggle={onToggleVocab}
        disabled={disabled}
      />
    </div>
  );
}
