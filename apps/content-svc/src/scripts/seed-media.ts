/**
 * Tải audio dùng chung của đề thi lên MinIO (bucket `media`, đọc công khai):
 *   data/intro/intro.mp3           → media/intro/intro.mp3          (lời mở đầu phần Listening)
 *   data/directions/*.mp3          → media/directions/*.mp3         (directions Part 1–4)
 * Đường dẫn khớp với exams.intro_audio_url / parts.direction_audio_url do seed:taxonomy ghi.
 *
 *   npm run seed:media -- [<dataDir>]
 */
import { Client } from 'minio';
import * as fs from 'fs';
import * as path from 'path';

const DATA_DIR = path.resolve(
  process.argv[2] ?? path.join(__dirname, '../../../../data'),
);
const FOLDERS = ['intro', 'directions'];
const BUCKET = 'media';

const minioRaw = process.env.MINIO_ENDPOINT || 'localhost';
const minioUrl = minioRaw.startsWith('http') ? new URL(minioRaw) : null;
const minio = new Client({
  endPoint: minioUrl ? minioUrl.hostname : minioRaw,
  port: Number(minioUrl?.port || process.env.MINIO_PORT || 9000),
  useSSL: minioRaw.startsWith('https'),
  accessKey: process.env.MINIO_ACCESS_KEY || 'toeic',
  secretKey: process.env.MINIO_SECRET_KEY || 'toeic_pass',
});

async function run() {
  if (!(await minio.bucketExists(BUCKET)))
    await minio.makeBucket(BUCKET, 'us-east-1');
  await minio.setBucketPolicy(
    BUCKET,
    JSON.stringify({
      Version: '2012-10-17',
      Statement: [
        {
          Effect: 'Allow',
          Principal: { AWS: ['*'] },
          Action: ['s3:GetObject'],
          Resource: [`arn:aws:s3:::${BUCKET}/*`],
        },
      ],
    }),
  );
  let count = 0;
  for (const folder of FOLDERS) {
    const dir = path.join(DATA_DIR, folder);
    if (!fs.existsSync(dir)) {
      console.warn(`  [cảnh báo] thiếu thư mục ${dir}`);
      continue;
    }
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.mp3'))) {
      await minio.fPutObject(
        BUCKET,
        `${folder}/${file}`,
        path.join(dir, file),
        {
          'Content-Type': 'audio/mpeg',
        },
      );
      console.log(`  ${BUCKET}/${folder}/${file}`);
      count++;
    }
  }
  console.log(`✅ Đã tải ${count} file audio dùng chung.`);
}

run().catch((e) => {
  console.error('❌', e.message ?? e);
  process.exit(1);
});
