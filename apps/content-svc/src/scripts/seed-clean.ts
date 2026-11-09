import { Client } from 'minio';
import AppDataSource from '../../data-source';

const minioEndpointRaw = process.env.MINIO_ENDPOINT || 'localhost';
const minioUrl = minioEndpointRaw.startsWith('http')
  ? new URL(minioEndpointRaw)
  : null;
const MINIO_ENDPOINT = minioUrl ? minioUrl.hostname : minioEndpointRaw;
const MINIO_PORT =
  minioUrl && minioUrl.port
    ? parseInt(minioUrl.port)
    : parseInt(process.env.MINIO_PORT || '9000');
const MINIO_ACCESS_KEY = process.env.MINIO_ACCESS_KEY || 'toeic';
const MINIO_SECRET_KEY = process.env.MINIO_SECRET_KEY || 'toeic_pass';
const BUCKET_NAME = 'toeic-media';

const minioClient = new Client({
  endPoint: MINIO_ENDPOINT,
  port: MINIO_PORT,
  useSSL: minioEndpointRaw.startsWith('https'),
  accessKey: MINIO_ACCESS_KEY,
  secretKey: MINIO_SECRET_KEY,
});

async function clearMinio() {
  console.log('🪣 Đang dọn dẹp MinIO bucket...');
  try {
    const bucketExists = await minioClient.bucketExists(BUCKET_NAME);
    if (!bucketExists) {
      console.log('   -> Bucket không tồn tại, bỏ qua.');
      return;
    }

    const objectsStream = minioClient.listObjects(BUCKET_NAME, '', true);
    const objectsToRemove: string[] = [];

    for await (const obj of objectsStream) {
      objectsToRemove.push(obj.name);
    }

    if (objectsToRemove.length > 0) {
      await minioClient.removeObjects(BUCKET_NAME, objectsToRemove);
      console.log(`   -> Đã xoá ${objectsToRemove.length} files trong MinIO.`);
    } else {
      console.log('   -> Bucket rỗng.');
    }
  } catch (error) {
    console.error('❌ Lỗi khi dọn dẹp MinIO:', error);
  }
}

async function clearDatabase() {
  console.log('🗄️ Đang dọn dẹp Database PostgreSQL...');
  await AppDataSource.initialize();

  const queryRunner = AppDataSource.createQueryRunner();
  await queryRunner.connect();

  try {
    // Tắt kiểm tra foreign key tạm thời để truncate
    await queryRunner.query('SET session_replication_role = replica;');

    const tables = [
      'content_svc.test_questions',
      'content_svc.choices',
      'content_svc.questions',
      'content_svc.passages',
      'content_svc.tests',
      'content_svc.parts',
      'content_svc.exams',
      'content_svc.passage_types',
      'content_svc.question_types',
    ];

    for (const table of tables) {
      console.log(`   -> Truncate ${table}...`);
      await queryRunner.query(`TRUNCATE TABLE ${table} CASCADE;`);
    }

    // Bật lại
    await queryRunner.query('SET session_replication_role = DEFAULT;');
    console.log('   -> Đã xoá sạch dữ liệu trong DB.');
  } catch (error) {
    console.error('❌ Lỗi khi dọn dẹp Database:', error);
  } finally {
    await queryRunner.release();
    await AppDataSource.destroy();
  }
}

async function runClean() {
  console.log('=== BẮT ĐẦU DỌN DẸP TOÀN BỘ DATA MOCK TEST ===');
  await clearMinio();
  await clearDatabase();
  console.log('✅ HOÀN TẤT! Bạn có thể chạy lại lệnh seed:mock-test.');
}

runClean().catch(console.error);
