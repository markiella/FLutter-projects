const nodemailer = require('nodemailer');

class EmailService {
  constructor() {
    this.transporter = null;
    this.initTransporter();
  }

  initTransporter() {
    const host = process.env.SMTP_HOST || 'smtp.gmail.com';
    const port = parseInt(process.env.SMTP_PORT, 10) || 587;
    const secure = process.env.SMTP_SECURE === 'true' || port === 465;
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;

    if (user && pass) {
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: { user, pass },
      });
      console.log(`[EmailService] SMTP Transporter configured for ${user}`);
    } else {
      console.log('[EmailService] SMTP credentials not set in .env. OTP will be printed to server console log.');
    }
  }

  /**
   * F1 hardening: the raw code is only ever printed to the console as a DEV fallback, when no
   * real SMTP transporter is configured — once real email delivery works, nothing sensitive
   * should be sitting in server logs (acceptance scenario: "nothing is printed to the console").
   */
  logOtpForDev(label, toEmail, otp) {
    if (this.transporter) return;
    console.log(`\n======================================================`);
    console.log(`📬 [${label} — DEV FALLBACK, no SMTP configured] Email: ${toEmail}`);
    console.log(`🔑 Code: >>> ${otp} <<<`);
    console.log(`======================================================\n`);
  }

  /**
   * Send 6-digit OTP email for account verification
   */
  async sendVerificationEmail(toEmail, otp, fullName = 'Tourist') {
    const from = process.env.EMAIL_FROM || '"BiliRoute Support" <noreply@biliroute.com>';
    const subject = 'Your BiliRoute Verification Code';

    const htmlContent = `
      <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
        <div style="background: linear-gradient(135deg, #0F2554 0%, #1458D4 100%); padding: 32px 24px; text-align: center;">
          <h1 style="color: #ffffff; margin: 0; font-size: 24px; font-weight: 800; letter-spacing: -0.5px;">BiliRoute</h1>
          <p style="color: #7DD3FC; margin: 4px 0 0 0; font-size: 12px; font-weight: 600;">Smart Mobility & Tourism Platform</p>
        </div>
        <div style="padding: 32px 24px; text-align: center;">
          <h2 style="color: #0F172A; margin: 0 0 12px 0; font-size: 20px;">Verify Your Email Address</h2>
          <p style="color: #64748B; font-size: 14px; line-height: 1.6; margin: 0 0 24px 0;">
            Hello ${fullName},<br>
            Thank you for registering with BiliRoute. Use the verification code below to complete your registration:
          </p>
          <div style="background-color: #F8FAFC; border: 2px dashed #0D9488; border-radius: 12px; padding: 20px; margin: 0 auto 24px auto; display: inline-block;">
            <span style="font-family: 'Courier New', monospace; font-size: 36px; font-weight: 900; letter-spacing: 8px; color: #0D9488;">${otp}</span>
          </div>
          <p style="color: #EF4444; font-size: 12px; font-weight: 600; margin: 0 0 24px 0;">
            ⏰ This code will expire in 10 minutes.
          </p>
          <hr style="border: none; border-top: 1px solid #E2E8F0; margin: 24px 0;">
          <p style="color: #94A3B8; font-size: 11px; margin: 0;">
            If you did not create a BiliRoute account, you can safely ignore this email.
          </p>
        </div>
        <div style="background-color: #F1F5F9; padding: 16px; text-align: center; font-size: 11px; color: #64748B;">
          &copy; 2026 BiliRoute • Official Biliran Tourism System
        </div>
      </div>
    `;

    this.logOtpForDev('REGISTRATION OTP', toEmail, otp);

    if (this.transporter) {
      try {
        await this.transporter.sendMail({
          from,
          to: toEmail,
          subject,
          html: htmlContent,
        });
        console.log(`[EmailService] Verification email successfully sent to ${toEmail}`);
      } catch (err) {
        console.error(`[EmailService] Failed to send email via SMTP:`, err.message);
      }
    }
  }

  /**
   * Send 6-digit OTP email for password reset
   */
  async sendPasswordResetEmail(toEmail, otp, fullName = 'User') {
    const from = process.env.EMAIL_FROM || '"BiliRoute Support" <noreply@biliroute.com>';
    const subject = 'BiliRoute Password Reset Code';

    const htmlContent = `
      <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
        <div style="background: linear-gradient(135deg, #0F2554 0%, #0D9488 100%); padding: 32px 24px; text-align: center;">
          <h1 style="color: #ffffff; margin: 0; font-size: 24px; font-weight: 800;">BiliRoute</h1>
          <p style="color: #99F6E4; margin: 4px 0 0 0; font-size: 12px;">Password Recovery</p>
        </div>
        <div style="padding: 32px 24px; text-align: center;">
          <h2 style="color: #0F172A; margin: 0 0 12px 0; font-size: 20px;">Password Reset Request</h2>
          <p style="color: #64748B; font-size: 14px; line-height: 1.6; margin: 0 0 24px 0;">
            Hello ${fullName},<br>
            We received a request to reset your password. Use the code below to proceed:
          </p>
          <div style="background-color: #F8FAFC; border: 2px dashed #0284C7; border-radius: 12px; padding: 20px; margin: 0 auto 24px auto; display: inline-block;">
            <span style="font-family: 'Courier New', monospace; font-size: 36px; font-weight: 900; letter-spacing: 8px; color: #0284C7;">${otp}</span>
          </div>
          <p style="color: #EF4444; font-size: 12px; font-weight: 600; margin: 0 0 24px 0;">
            ⏰ This code will expire in 10 minutes.
          </p>
        </div>
      </div>
    `;

    this.logOtpForDev('PASSWORD RESET OTP', toEmail, otp);

    if (this.transporter) {
      try {
        await this.transporter.sendMail({
          from,
          to: toEmail,
          subject,
          html: htmlContent,
        });
        console.log(`[EmailService] Password reset email successfully sent to ${toEmail}`);
      } catch (err) {
        console.error(`[EmailService] Failed to send password reset email via SMTP:`, err.message);
      }
    }
  }
}

module.exports = new EmailService();
