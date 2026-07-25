import { Controller } from '@nestjs/common';
import { UexamUgoalsService } from './exam-goals.service';

@Controller('exam-goals')
export class UexamUgoalsController {
  constructor(private readonly uexamUgoalsService: UexamUgoalsService) {}
}
