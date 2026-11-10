import { ArrayMaxSize, IsArray, IsString } from 'class-validator';

export class SetRolePermissionsDto {
  @IsArray({ message: 'permissions phải là danh sách mã quyền' })
  @ArrayMaxSize(100)
  @IsString({ each: true })
  permissions!: string[];
}
