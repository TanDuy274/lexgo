import { Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

/**
 * Gửi mail qua Gmail SMTP bằng mật khẩu ứng dụng (Google Account → Bảo mật → Mật khẩu ứng dụng).
 * Chưa cấu hình MAIL_USER / MAIL_APP_PASSWORD thì không gửi, chỉ in link ra log để test ở dev.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter | null;
  private readonly from: string;

  constructor() {
    const user = process.env.MAIL_USER?.trim();
    // Google hiển thị mật khẩu ứng dụng theo 4 nhóm cách nhau bằng dấu cách
    const pass = process.env.MAIL_APP_PASSWORD?.replace(/\s+/g, '');
    this.from = process.env.MAIL_FROM?.trim() || `Lexgo <${user}>`;
    this.transporter =
      user && pass
        ? nodemailer.createTransport({ service: 'gmail', auth: { user, pass } })
        : null;
    if (!this.transporter) {
      this.logger.warn(
        'Chưa cấu hình MAIL_USER / MAIL_APP_PASSWORD — mail chỉ được in ra log',
      );
    }
  }

  get enabled(): boolean {
    return this.transporter !== null;
  }

  async sendVerificationEmail(
    to: string,
    fullName: string | null,
    link: string,
  ) {
    if (!this.transporter) {
      this.logger.log(`[DEV] Link xác minh cho ${to}: ${link}`);
      return;
    }
    const name = fullName?.trim() || 'bạn';
    const hours = process.env.EMAIL_VERIFICATION_EXPIRES_IN_HOURS ?? '2';
    await this.transporter.sendMail({
      from: this.from,
      to,
      subject: 'Xác minh email tài khoản Lexgo',
      text:
        `Chào ${name},\n\nBấm vào link sau để xác minh email và kích hoạt tài khoản Lexgo:\n${link}\n\n` +
        `Link có hiệu lực trong ${hours} giờ. Nếu bạn không đăng ký, hãy bỏ qua email này.`,
      html: `
        <div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#1f2937">
          <h2 style="margin-bottom:8px">Chào ${escapeHtml(name)},</h2>
          <p>Cảm ơn bạn đã đăng ký Lexgo. Bấm nút bên dưới để xác minh email và kích hoạt tài khoản.</p>
          <p style="margin:28px 0">
            <a href="${link}" style="background:#2563eb;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold">
              Xác minh email
            </a>
          </p>
          <p style="font-size:13px;color:#6b7280">
            Link có hiệu lực trong ${hours} giờ. Nếu nút không bấm được, mở link này:<br>
            <a href="${link}">${link}</a>
          </p>
          <p style="font-size:13px;color:#6b7280">Nếu bạn không đăng ký tài khoản, hãy bỏ qua email này.</p>
        </div>`,
    });
    this.logger.log(`Đã gửi mail xác minh tới ${to}`);
  }

  async sendPasswordResetEmail(
    to: string,
    fullName: string | null,
    link: string,
    minutes: number,
  ) {
    if (!this.transporter) {
      this.logger.log(`[DEV] Link đặt lại mật khẩu cho ${to}: ${link}`);
      return;
    }
    const name = fullName?.trim() || 'bạn';
    await this.transporter.sendMail({
      from: this.from,
      to,
      subject: 'Đặt lại mật khẩu tài khoản Lexgo',
      text:
        `Chào ${name},\n\nBạn (hoặc ai đó) vừa yêu cầu đặt lại mật khẩu tài khoản Lexgo. Mở link sau để đặt mật khẩu mới:\n${link}\n\n` +
        `Link có hiệu lực trong ${minutes} phút và chỉ dùng được một lần. Nếu bạn không yêu cầu, hãy bỏ qua email này, mật khẩu cũ vẫn giữ nguyên.`,
      html: `
        <div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#1f2937">
          <h2 style="margin-bottom:8px">Chào ${escapeHtml(name)},</h2>
          <p>Bạn (hoặc ai đó) vừa yêu cầu đặt lại mật khẩu tài khoản Lexgo. Bấm nút bên dưới để đặt mật khẩu mới.</p>
          <p style="margin:28px 0">
            <a href="${link}" style="background:#2563eb;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold">
              Đặt lại mật khẩu
            </a>
          </p>
          <p style="font-size:13px;color:#6b7280">
            Link có hiệu lực trong ${minutes} phút và chỉ dùng được một lần. Nếu nút không bấm được, mở link này:<br>
            <a href="${link}">${link}</a>
          </p>
          <p style="font-size:13px;color:#6b7280">Nếu bạn không yêu cầu, hãy bỏ qua email này, mật khẩu cũ vẫn giữ nguyên.</p>
        </div>`,
    });
    this.logger.log(`Đã gửi mail đặt lại mật khẩu tới ${to}`);
  }
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
