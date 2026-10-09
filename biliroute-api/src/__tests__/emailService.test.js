const emailService = require('../services/email.service');

describe('EmailService.logOtpForDev — F1: never print the raw code once real SMTP is configured', () => {
  afterEach(() => {
    emailService.transporter = null;
  });

  test('logs the code when no transporter is configured', () => {
    emailService.transporter = null;
    const spy = jest.spyOn(console, 'log').mockImplementation(() => {});
    emailService.logOtpForDev('TEST', 'a@b.com', '123456');
    expect(spy.mock.calls.some((call) => call.join(' ').includes('123456'))).toBe(true);
    spy.mockRestore();
  });

  test('does NOT log the code once a real transporter is configured', () => {
    emailService.transporter = { sendMail: jest.fn() }; // stand-in for a real nodemailer transporter
    const spy = jest.spyOn(console, 'log').mockImplementation(() => {});
    emailService.logOtpForDev('TEST', 'a@b.com', '654321');
    expect(spy.mock.calls.some((call) => call.join(' ').includes('654321'))).toBe(false);
    spy.mockRestore();
  });
});
