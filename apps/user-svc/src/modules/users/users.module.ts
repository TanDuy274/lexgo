import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { UusersController } from './users.controller';
import { UusersService } from './users.service';
import { User } from './entities/user.entity';
import { Role } from '../auth/entities/role.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, Role]),
    // JwtAuthGuard chỉ cần public key để verify token RS256
    JwtModule.register({ publicKey: process.env.JWT_PUBLIC_KEY }),
  ],
  controllers: [UusersController],
  providers: [UusersService],
  exports: [UusersService],
})
export class UusersModule {}
