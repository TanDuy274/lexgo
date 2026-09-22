import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UusersController } from './users.controller';
import { UusersService } from './users.service';
import { User } from './entities/user.entity';
import { Role } from '../auth/entities/role.entity';

@Module({
  imports: [TypeOrmModule.forFeature([User, Role])],
  controllers: [UusersController],
  providers: [UusersService],
  exports: [UusersService],
})
export class UusersModule {}
