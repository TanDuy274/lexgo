import { DataSource } from 'typeorm';
import { Client } from 'minio';
import * as fs from 'fs';
import * as path from 'path';
import AppDataSource from '../../data-source';
import { Exam } from '../modules/taxonomy/entities/exam.entity';
import { Part } from '../modules/taxonomy/entities/part.entity';
import { QuestionType } from '../modules/taxonomy/entities/question-type.entity';
import { PassageType } from '../modules/taxonomy/entities/passage-type.entity';
import { Test } from '../modules/tests/entities/test.entity';
import { Passage } from '../modules/questions/entities/passage.entity';
import { Question } from '../modules/questions/entities/question.entity';
import { Choice } from '../modules/questions/entities/choice.entity';

// -------------------------------------------------------------
// CONFIGURATION
// -------------------------------------------------------------
const args = process.argv.slice(2);

// Truyền đường dẫn qua command line: npm run seed:mock-test <đường_dẫn_json> <đường_dẫn_thư_mục_media>
const JSON_DATA_PATH = args[0]
  ? path.resolve(process.cwd(), args[0])
  : path.resolve(__dirname, '../../../../data/final_b7f26702-bd44-489f-987e-e6f093b69895.json');

const DOWNLOAD_BASE_DIR = args[1]
  ? path.resolve(process.cwd(), args[1])
  : path.resolve(__dirname, '../../../../data/media/b7f26702-bd44-489f-987e-e6f093b69895');
// Vì trong JSON, audioUrl = "downloads/media/1.mp3", ta cần basePath để trỏ tới thư mục scripts/scraper/downloads/media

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
// -------------------------------------------------------------

const minioClient = new Client({
  endPoint: MINIO_ENDPOINT,
  port: MINIO_PORT,
  useSSL: minioEndpointRaw.startsWith('https'),
  accessKey: MINIO_ACCESS_KEY,
  secretKey: MINIO_SECRET_KEY,
});

async function uploadToMinio(localPath: string): Promise<string | null> {
  if (!localPath) return null;

  // Trong JSON, localPath có dạng "downloads/media/1.mp3". Ta chỉ lấy tên file.
  const filename = path.basename(localPath);
  const absolutePath = path.join(DOWNLOAD_BASE_DIR, filename);

  if (!fs.existsSync(absolutePath)) {
    console.warn(`[CẢNH BÁO] Không tìm thấy file local: ${absolutePath}`);
    return null;
  }

  // Tên file trên MinIO
  const objectName = `tests/toeic_lr/${path.basename(localPath)}`;

  try {
    await minioClient.fPutObject(BUCKET_NAME, objectName, absolutePath, {});
    // Trả về public URL để frontend có thể truy cập
    const publicHost = 'localhost';
    return `http://${publicHost}:${MINIO_PORT}/${BUCKET_NAME}/${objectName}`;
  } catch (error) {
    console.error(`[LỖI] Upload MinIO thất bại cho ${absolutePath}:`, error);
    return null;
  }
}

async function bootstrapTaxonomy(dataSource: DataSource) {
  const queryRunner = dataSource.createQueryRunner();
  await queryRunner.connect();
  await queryRunner.startTransaction();

  try {
    const examRepo = queryRunner.manager.getRepository(Exam);
    const partRepo = queryRunner.manager.getRepository(Part);
    const qTypeRepo = queryRunner.manager.getRepository(QuestionType);
    const pTypeRepo = queryRunner.manager.getRepository(PassageType);

    // 1. Khởi tạo Exam
    let exam = await examRepo.findOneBy({ code: 'TOEIC' });
    if (!exam) {
      exam = examRepo.create({
        code: 'TOEIC',
        name: 'TOEIC Listening & Reading',
        language: 'en',
      });
      await examRepo.save(exam);
    }

    // 2. Khởi tạo Question Type
    let qType = await qTypeRepo.findOneBy({ code: 'single' });
    if (!qType) {
      qType = qTypeRepo.create({
        code: 'single',
        name: 'Câu hỏi đơn',
      });
      await qTypeRepo.save(qType);
    }

    // 3. Khởi tạo Passage Type
    let pType = await pTypeRepo.findOneBy({ code: 'article' });
    if (!pType) {
      pType = pTypeRepo.create({
        code: 'article',
        name: 'Bài đọc',
      });
      await pTypeRepo.save(pType);
    }

    // 4. Khởi tạo 7 Parts
    const partDefs = [
      {
        code: 'P1',
        name: 'Part 1 - Photographs',
        skill: 'listening',
        standardQuestionCount: 6,
      },
      {
        code: 'P2',
        name: 'Part 2 - Question-Response',
        skill: 'listening',
        standardQuestionCount: 25,
      },
      {
        code: 'P3',
        name: 'Part 3 - Conversations',
        skill: 'listening',
        standardQuestionCount: 39,
      },
      {
        code: 'P4',
        name: 'Part 4 - Short Talks',
        skill: 'listening',
        standardQuestionCount: 30,
      },
      {
        code: 'P5',
        name: 'Part 5 - Incomplete Sentences',
        skill: 'reading',
        standardQuestionCount: 30,
      },
      {
        code: 'P6',
        name: 'Part 6 - Text Completion',
        skill: 'reading',
        standardQuestionCount: 16,
      },
      {
        code: 'P7',
        name: 'Part 7 - Reading Comprehension',
        skill: 'reading',
        standardQuestionCount: 54,
      },
    ];

    const partMap = new Map<string, Part>();
    for (const pd of partDefs) {
      let part = await partRepo.findOneBy({
        exam: { id: exam.id },
        code: pd.code,
      });
      if (!part) {
        part = partRepo.create({
          code: pd.code,
          name: pd.name,
          skill: pd.skill,
          standardQuestionCount: pd.standardQuestionCount,
          exam,
        });
        await partRepo.save(part);
      } else {
        part.standardQuestionCount = pd.standardQuestionCount;
        await partRepo.save(part);
      }
      partMap.set(pd.code, part);
    }

    await queryRunner.commitTransaction();
    return { exam, partMap, qType, pType };
  } catch (error) {
    await queryRunner.rollbackTransaction();
    throw error;
  } finally {
    await queryRunner.release();
  }
}

async function runSeeder() {
  console.log('🚀 Khởi động Seeder...');

  if (!fs.existsSync(JSON_DATA_PATH)) {
    throw new Error(`[LỖI] Không tìm thấy file JSON: ${JSON_DATA_PATH}`);
  }

  // Khởi tạo MinIO Bucket
  const bucketExists = await minioClient.bucketExists(BUCKET_NAME);
  if (!bucketExists) {
    console.log(`🪣 Khởi tạo MinIO bucket: ${BUCKET_NAME}`);
    await minioClient.makeBucket(BUCKET_NAME, 'us-east-1');
    // Set public policy
    const policy = {
      Version: '2012-10-17',
      Statement: [
        {
          Effect: 'Allow',
          Principal: { AWS: ['*'] },
          Action: ['s3:GetObject'],
          Resource: [`arn:aws:s3:::${BUCKET_NAME}/*`],
        },
      ],
    };
    await minioClient.setBucketPolicy(BUCKET_NAME, JSON.stringify(policy));
  }

  // Kết nối Database
  await AppDataSource.initialize();
  console.log('✅ Đã kết nối Database.');

  // Bootstrap Taxonomy
  console.log('🌱 Đang kiểm tra danh mục nền (Taxonomy)...');
  const { exam, partMap, qType, pType } =
    await bootstrapTaxonomy(AppDataSource);

  // Đọc JSON
  const rawData = fs.readFileSync(JSON_DATA_PATH, 'utf-8');
  const examData = JSON.parse(rawData);

  const queryRunner = AppDataSource.createQueryRunner();
  await queryRunner.connect();
  await queryRunner.startTransaction();

  try {
    const testRepo = queryRunner.manager.getRepository(Test);
    const passageRepo = queryRunner.manager.getRepository(Passage);
    const questionRepo = queryRunner.manager.getRepository(Question);
    const choiceRepo = queryRunner.manager.getRepository(Choice);
    const pTypeRepo = queryRunner.manager.getRepository(PassageType);

    console.log(`📝 Đang khởi tạo Test: ${examData.testTitle}`);
    const newTest = testRepo.create({
      examId: exam.id,
      title: examData.testTitle,
      type: examData.testType,
      status: 'published',
      totalQuestions: 200,
    });
    await testRepo.save(newTest);

    // Chúng ta sẽ lưu tất cả các questions của bài test này để cập nhật mảng questions (ManyToMany trong entity Test)
    const allQuestions: Question[] = [];

    // Duyệt qua từng Part trong file JSON
    for (const partData of examData.parts) {
      const mappedPartCode = partData.partCode.replace('part_', 'P');
      const partEntity = partMap.get(mappedPartCode);
      if (!partEntity) continue;

      console.log(`⏳ Đang xử lý ${partData.partCode} -> ${mappedPartCode}...`);

      // 1. Passages (Đoạn văn). File nguồn có thể liệt kê nhóm không theo thứ tự
      // (vd. Part 7 bắt đầu bằng 152-153), còn order_no đánh theo vị trí → sắp theo questionNo trước.
      const firstNo = (p: any): number =>
        Math.min(
          ...(p.questions || []).map((q: any) => q.questionNo ?? Infinity),
        );
      const passagesInOrder = [...(partData.passages || [])].sort(
        (a: any, b: any) => firstNo(a) - firstNo(b),
      );
      for (const pData of passagesInOrder) {
        // Upload media của Passage
        const minioAudioUrl = await uploadToMinio(pData.audioUrl);
        const minioImageUrl = await uploadToMinio(pData.imageUrl);

        let pContent = pData.content || '';
        let pTranslation = pData.translation || undefined;
        if (pData.title) {
          pContent = `**${pData.title}**\n\n${pContent}`;
        }

        let currentPType: PassageType | null = pType; // fallback to article
        if (pData.passageType) {
          currentPType = await pTypeRepo.findOneBy({ code: pData.passageType });
          if (!currentPType) {
            currentPType = pTypeRepo.create({
              code: pData.passageType,
              name: pData.passageType, // fallback name
            });
            await pTypeRepo.save(currentPType);
          }
        }

        const passage = passageRepo.create({
          part: partEntity,
          type: currentPType!,
          content: pContent,
          translation: pTranslation,
          audioUrl: minioAudioUrl || undefined,
          imageUrl: minioImageUrl || undefined,
        });
        await passageRepo.save(passage);

        // Duyệt câu hỏi trong passage
        for (const qData of pData.questions || []) {
          const qAudioUrl = await uploadToMinio(qData.audioUrl);
          const qImageUrl = await uploadToMinio(qData.imageUrl);

          let finalContent = qData.content || '';
          if (qImageUrl) {
            finalContent = `![image](${qImageUrl})\n\n${finalContent}`;
          }

          let finalExpl = qData.explanation || '';
          if (qData.aiExplanation) {
            finalExpl += finalExpl
              ? `\n\n**AI Explanation:**\n${qData.aiExplanation}`
              : `**AI Explanation:**\n${qData.aiExplanation}`;
          }

          const question = questionRepo.create({
            part: partEntity,
            passage: passage,
            questionType: qType,
            content: finalContent,
            translation: qData.translation || undefined,
            audioUrl: qAudioUrl || undefined,
            explanation: finalExpl || undefined,
            reviewStatus: 'approved',
          });
          await questionRepo.save(question);
          allQuestions.push(question);

          // Tạo choices
          for (const cData of qData.choices || []) {
            const choice = choiceRepo.create({
              question,
              label: cData.label,
              content: cData.content,
              translation: undefined,
              isCorrect: cData.isCorrect,
            });
            await choiceRepo.save(choice);
          }
        }
      }

      // 2. Questions (Câu hỏi lẻ)
      for (const qData of partData.questions || []) {
        const qAudioUrl = await uploadToMinio(qData.audioUrl);
        const qImageUrl = await uploadToMinio(qData.imageUrl); // Question ko có trường ảnh, tạm skip nếu DB ko có

        // Vì Database của bạn bảng Question không có cột image_url, ta sẽ chèn nó vào dạng Markdown trong cột content
        let finalContent = qData.content || '';
        if (qImageUrl) {
          finalContent = `![image](${qImageUrl})\n\n${finalContent}`;
        }

        let finalExpl = qData.explanation || '';
        if (qData.aiExplanation) {
          finalExpl += finalExpl
            ? `\n\n**AI Explanation:**\n${qData.aiExplanation}`
            : `**AI Explanation:**\n${qData.aiExplanation}`;
        }

        const question = questionRepo.create({
          part: partEntity,
          questionType: qType,
          content: finalContent,
          translation: qData.translation || undefined,
          audioUrl: qAudioUrl || undefined,
          explanation: finalExpl || undefined,
          reviewStatus: 'approved',
        });
        await questionRepo.save(question);
        allQuestions.push(question);

        // Tạo choices
        for (const cData of qData.choices || []) {
          const choice = choiceRepo.create({
            question,
            label: cData.label,
            content: cData.content,
            translation: undefined,
            isCorrect: cData.isCorrect,
          });
          await choiceRepo.save(choice);
        }
      }
    }

    // Cập nhật Test-Questions qua pivot table (dùng raw insert vì entity Test không còn questions trực tiếp)
    if (allQuestions.length > 0) {
      const values = allQuestions
        .map((q, idx) => `('${newTest.id}', '${q.id}', ${idx + 1})`)
        .join(', ');
      await queryRunner.query(
        `INSERT INTO content_svc.test_questions (test_id, question_id, order_no) VALUES ${values} ON CONFLICT DO NOTHING`,
      );
      await testRepo.update(newTest.id, {
        totalQuestions: allQuestions.length,
      });
    }

    await queryRunner.commitTransaction();
    console.log(
      `\n🎉 HOÀN TẤT! Đã import xong đề thi "${examData.testTitle}" với ${allQuestions.length} câu hỏi.`,
    );
  } catch (error) {
    console.error(`\n❌ LỖI NGHIÊM TRỌNG! Đang Rollback dữ liệu...`);
    await queryRunner.rollbackTransaction();
    console.error(error);
  } finally {
    await queryRunner.release();
    await AppDataSource.destroy();
  }
}

runSeeder().catch(console.error);
