import { IsIn } from 'class-validator';

export class UpdateTestStatusDto {
  @IsIn(['draft', 'published', 'archived'])
  status: 'draft' | 'published' | 'archived';
}
