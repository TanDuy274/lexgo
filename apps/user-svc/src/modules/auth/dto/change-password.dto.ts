import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

/** api-gateway gửi sang (userId lấy từ access token đã xác thực, không do client tự khai) */
export class ChangePasswordDto {
  @IsUUID()
  userId: string;

  /** Bỏ trống được khi tài khoản chưa có mật khẩu (chỉ đăng nhập Google) */
  @IsOptional()
  @IsString()
  currentPassword?: string;

  @IsNotEmpty({ message: 'Mật khẩu mới không được để trống' })
  @IsString()
  @MinLength(6, { message: 'Mật khẩu mới phải từ 6 ký tự trở lên' })
  @MaxLength(72, { message: 'Mật khẩu mới tối đa 72 ký tự' })
  newPassword: string;

  @IsNotEmpty({ message: 'Vui lòng nhập lại mật khẩu mới' })
  @IsString()
  confirmPassword: string;
}
