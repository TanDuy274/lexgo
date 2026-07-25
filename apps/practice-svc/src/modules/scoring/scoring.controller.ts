import { Controller } from '@nestjs/common';
import { UscoringService } from './scoring.service';

@Controller('scoring')
export class UscoringController {
  constructor(private readonly uscoringService: UscoringService) {}
}
