import { Controller } from '@nestjs/common';
import { UtestsService } from './tests.service';

@Controller('tests')
export class UtestsController {
  constructor(private readonly utestsService: UtestsService) {}
}
