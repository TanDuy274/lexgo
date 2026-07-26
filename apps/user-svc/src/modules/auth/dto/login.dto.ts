import { IsBoolean, IsNotEmpty, IsOptional, IsString, IsIn } from 'class-validator';

export class LoginDto {
    @IsNotEmpty({ message: 'Tên đăng nhập hoặc Email không được để trống' })
    @IsString()
    usernameOrEmail: string;

    @IsNotEmpty({ message: 'Mật khẩu không được để trống' })
    @IsString()
    password: string;

    @IsOptional()
    @IsBoolean()
    rememberMe?: boolean;

    @IsOptional()
    @IsString()
    @IsIn(['admin', 'client'], { message: 'portal phải là "admin" hoặc "client"' })
    portal?: 'admin' | 'client';
}