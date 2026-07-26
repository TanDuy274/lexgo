import { IsEmail, IsNotEmpty, IsOptional, IsString, MinLength, Matches } from 'class-validator';

export class RegisterDto {
    @IsNotEmpty({ message: 'Họ và tên không được để trống' })
    @IsString()
    fullName: string;

    @IsNotEmpty({ message: 'Tên đăng nhập không được để trống' })
    @IsString()
    @MinLength(4, { message: 'Tên đăng nhập phải có ít nhất 4 ký tự' })
    username: string;

    @IsNotEmpty({ message: 'Mật khẩu không được để trống' })
    @MinLength(6, { message: 'Mật khẩu phải từ 6 ký tự trở lên' })
    password: string;

    @IsNotEmpty({ message: 'Vui lòng nhập lại mật khẩu' })
    @IsString()
    confirmPassword: string;

    @IsEmail({}, { message: 'Email không đúng định dạng' })
    email: string;

}