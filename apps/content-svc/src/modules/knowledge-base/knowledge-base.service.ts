import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { KnowledgeBase } from './entities/knowledge-base.entity';

@Injectable()
export class KnowledgeBaseService {
  constructor(
    @InjectRepository(KnowledgeBase)
    private readonly knowledgeBaseRepo: Repository<KnowledgeBase>,
  ) {}

  async create(createDto: { title: string; content: string; embedding?: number[] }) {
    const kb = this.knowledgeBaseRepo.create({
      title: createDto.title,
      content: createDto.content,
      embedding: createDto.embedding ? JSON.stringify(createDto.embedding) : undefined,
    });
    return this.knowledgeBaseRepo.save(kb);
  }

  findAll() {
    return this.knowledgeBaseRepo.find();
  }

  findOne(id: string) {
    return this.knowledgeBaseRepo.findOne({ where: { id } });
  }

  async search(vector: number[], limit: number = 3) {
    // pgvector uses <-> for L2 distance, <=> for cosine distance, <#> for inner product.
    // For normalized text embeddings (like OpenAI/Gemini), cosine distance is standard.
    const vectorString = JSON.stringify(vector);
    
    // We only select id, title, content (we don't need to return the giant embedding back)
    const results = await this.knowledgeBaseRepo
      .createQueryBuilder('kb')
      .select(['kb.id', 'kb.title', 'kb.content'])
      .orderBy('kb.embedding <=> :vector', 'ASC')
      .setParameters({ vector: vectorString })
      .limit(limit)
      .getMany();
      
    return results;
  }

  async update(id: string, updateDto: { title?: string; content?: string; embedding?: number[] }) {
    const kb = await this.knowledgeBaseRepo.findOne({ where: { id } });
    if (!kb) {
      return null;
    }
    
    if (updateDto.title) kb.title = updateDto.title;
    if (updateDto.content) kb.content = updateDto.content;
    if (updateDto.embedding) kb.embedding = JSON.stringify(updateDto.embedding);
    
    return this.knowledgeBaseRepo.save(kb);
  }

  remove(id: string) {
    return this.knowledgeBaseRepo.delete(id);
  }
}
