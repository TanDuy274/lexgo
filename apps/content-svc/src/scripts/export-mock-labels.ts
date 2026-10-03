/**
 * Xuất nhãn, giải thích và bản dịch do Lexgo tạo của ngân hàng mẫu ra
 * src/database/seeds/mock-labels.json (commit vào repo).
 *
 *   npm run seed:export-labels -- [<json nguồn> …]   (mặc định: mọi data/final_*.json)
 */
import * as fs from 'fs';
import * as path from 'path';
import AppDataSource from '../../data-source';
import { LABELS_PATH, readMockLabels } from './mock-labels';
import { listSources, loadSource, sourceTexts } from './mock-sources';

async function run() {
  const args = process.argv.slice(2);
  const sources = args.length
    ? args.map((p) => loadSource(path.resolve(p)))
    : listSources();
  if (!sources.length) throw new Error('Không có file nguồn data/final_*.json');

  await AppDataSource.initialize();
  try {
    const { items, passages, transcripts } = await readMockLabels(
      AppDataSource.manager,
      sourceTexts(sources),
    );
    fs.writeFileSync(
      LABELS_PATH,
      JSON.stringify(
        {
          sources: sources.map((s) => `dauenglish:${s.id}`),
          note: 'Nhãn (độ khó, chủ đề, dạng câu) do AI gợi ý cho ngân hàng mẫu, khóa theo id câu nguồn. Giải thích / bản dịch chỉ có ở chỗ file nguồn không có (do Lexgo tạo); bản dịch đoạn văn khóa theo id câu đầu nhóm. Sinh bằng npm run seed:export-labels.',
          items,
          passages,
          transcripts,
        },
        null,
        1,
      ) + '\n',
    );
    const v = Object.values(items);
    console.log(
      `✅ Đã xuất nhãn ${v.length} câu (${v.filter((i) => i.explanation).length} giải thích, ` +
        `${v.filter((i) => i.translation).length} bản dịch câu, ${v.filter((i) => i.choices).length} câu có dịch phương án, ` +
        `${Object.keys(passages ?? {}).length} bản dịch đoạn, ${Object.keys(transcripts ?? {}).length} transcript chép từ audio do Lexgo tạo) → ${LABELS_PATH}`,
    );
  } finally {
    await AppDataSource.destroy();
  }
}

run().catch((e) => {
  console.error('❌', e.message ?? e);
  process.exit(1);
});
