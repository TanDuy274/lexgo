import { Controller } from '@nestjs/common';
import { UtaxonomyService } from './taxonomy.service';

@Controller('taxonomy')
export class UtaxonomyController {
  constructor(private readonly utaxonomyService: UtaxonomyService) {}
}
