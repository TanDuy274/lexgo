/**
 * Xuất nhãn hiện tại của ngân hàng mẫu ra src/database/seeds/mock-labels.json (commit vào repo).
 *
 *   npm run seed:export-labels -- [<json nguồn>]
 */
import * as fs from 'fs';
import * as path from 'path';
import AppDataSource from '../../data-source';
import { LABELS_PATH, explanationOf, readMockLabels } from './mock-labels';

const SOURCE_ID = 'b7f26702-bd44-489f-987e-e6f093b69895';
const JSON_PATH = path.resolve(
  process.argv[2] ??
    path.join(__dirname, `../../../../data/final_${SOURCE_ID}.json`),
);

type SrcQ = {
  id: string;
  explanation?: string;
  aiExplanation?: string | null;
  preferAiExplanation?: boolean;
};

async function run() {
  const src = JSON.parse(fs.readFileSync(JSON_PATH, 'utf-8')) as {
    parts: { questions?: SrcQ[]; passages?: { questions: SrcQ[] }[] }[];
  };
  const sourceExplanations = new Map<string, string | null>();
  for (const p of src.parts)
    for (const q of [
      ...(p.questions ?? []),
      ...(p.passages ?? []).flatMap((x) => x.questions),
    ])
      sourceExplanations.set(q.id, explanationOf(q));

  await AppDataSource.initialize();
  try {
    const items = await readMockLabels(AppDataSource.manager, sourceExplanations);
    fs.writeFileSync(
      LABELS_PATH,
      JSON.stringify(
        {
          source: `dauenglish:${SOURCE_ID}`,
          note: 'Nhãn (độ khó, chủ đề, dạng câu) do AI gợi ý cho ngân hàng mẫu, khóa theo id câu nguồn. Giải thích chỉ có ở câu nguồn không có giải thích. Sinh bằng npm run seed:export-labels.',
          items,
        },
        null,
        1,
      ) + '\n',
    );
    const n = Object.keys(items).length;
    const withExpl = Object.values(items).filter((i) => i.explanation).length;
    console.log(`✅ Đã xuất nhãn ${n} câu (${withExpl} giải thích do Lexgo tạo) → ${LABELS_PATH}`);
  } finally {
    await AppDataSource.destroy();
  }
}

run().catch((e) => {
  console.error('❌', e.message ?? e);
  process.exit(1);
});
