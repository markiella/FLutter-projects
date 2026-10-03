const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const emailService = require('../services/email.service');

const generateToken = (userId) => {
  return jwt.sign({ id: userId }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });
};

// Generate a real random 6-digit OTP (e.g., 482910)
const generateOTP = () => {
  return crypto.randomInt(100000, 999999).toString();
};

/**
 * Generates and emails a password-reset OTP for the given user document,
 * and persists the OTP hash + expiry. Shared by `forgotPassword` and by
 * admin-created stakeholder accounts (see stakeholderAdmin.controller.js),
 * so there is exactly one place that mints reset OTPs — no separate
 * "temp credentials" mechanism, and no plaintext password is ever produced
 * or transmitted for these accounts.
 */
const triggerPasswordResetOtp = async (user) => {
  const otp = generateOTP();
  const salt = await bcrypt.genSalt(10);
  user.otpHash = await bcrypt.hash(otp, salt);
  user.otpExpiresAt = new Date(Date.now() + (parseInt(process.env.OTP_EXPIRES_MINUTES) || 10) * 60 * 1000);
  await user.save();

  console.log(`\n======================================================`);
  console.log(`📬 [PASSWORD SETUP OTP] Email: ${user.email}`);
  console.log(`🔑 Verification Code: >>> ${otp} <<<`);
  console.log(`======================================================\n`);

  await emailService.sendPasswordResetEmail(user.email, otp, user.fullName);
};

exports.register = async (req, res, next) => {
  try {
    const { fullName, email, password } = req.body;

    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'Email address is already registered',
      });
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    // Generate real 6-digit random OTP
    const otp = generateOTP();
    const otpHash = await bcrypt.hash(otp, salt);
    const otpExpiresAt = new Date(Date.now() + (parseInt(process.env.OTP_EXPIRES_MINUTES) || 10) * 60 * 1000);

    const user = await User.create({
      fullName,
      email: email.toLowerCase(),
      passwordHash,
      role: 'tourist',
      otpHash,
      otpExpiresAt,
    });

    const token = generateToken(user._id);

    console.log(`\n======================================================`);
    console.log(`📬 [REGISTRATION OTP] Email: ${email}`);
    console.log(`🔑 Verification Code: >>> ${otp} <<<`);
    console.log(`======================================================\n`);

    // Send real email via SMTP / Gmail
    await emailService.sendVerificationEmail(email, otp, fullName);

    res.status(201).json({
      success: true,
      message: 'Registration successful. Please verify your email using the OTP sent to your email.',
      data: {
        token,
        user: user.toPublicJSON(),
      },
    });
  } catch (error) {
    next(error);
  }
};

exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash');
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password',
      });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password',
      });
    }

    if (user.accountStatus === 'suspended') {
      return res.status(403).json({
        success: false,
        message: 'This account has been suspended. Contact the Tourism Office.',
      });
    }

    const token = generateToken(user._id);

    res.status(200).json({
      success: true,
      message: 'Login successful',
      data: {
        token,
        user: user.toPublicJSON(),
      },
    });
  } catch (error) {
    next(error);
  }
};

exports.verifyEmail = async (req, res, next) => {
  try {
    const { otp } = req.body;
    const user = await User.findById(req.userId).select('+otpHash +otpExpiresAt');

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (user.emailVerified) {
      return res.status(400).json({ success: false, message: 'Email is already verified' });
    }

    const isValidOtp = await user.compareOtp(otp);
    if (!isValidOtp) {
      return res.status(400).json({ success: false, message: 'Invalid or expired OTP code' });
    }

    user.emailVerified = true;
    user.emailVerifiedAt = new Date();
    user.otpHash = null;
    user.otpExpiresAt = null;
    await user.save();

    res.status(200).json({
      success: true,
      message: 'Email address verified successfully',
      data: { user: user.toPublicJSON() },
    });
  } catch (error) {
    next(error);
  }
};

exports.resendOtp = async (req, res, next) => {
  try {
    const user = await User.findById(req.userId).select('+otpHash +otpExpiresAt');
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (user.emailVerified) {
      return res.status(400).json({ success: false, message: 'Email is already verified' });
    }

    const otp = generateOTP();
    const salt = await bcrypt.genSalt(10);
    user.otpHash = await bcrypt.hash(otp, salt);
    user.otpExpiresAt = new Date(Date.now() + (parseInt(process.env.OTP_EXPIRES_MINUTES) || 10) * 60 * 1000);
    await user.save();

    console.log(`\n======================================================`);
    console.log(`📬 [RESEND OTP] Email: ${user.email}`);
    console.log(`🔑 Verification Code: >>> ${otp} <<<`);
    console.log(`======================================================\n`);

    await emailService.sendVerificationEmail(user.email, otp, user.fullName);

    res.status(200).json({
      success: true,
      message: 'A new OTP has been sent to your email',
    });
  } catch (error) {
    next(error);
  }
};

exports.forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;
    const user = await User.findOne({ email: email.toLowerCase() }).select('+otpHash +otpExpiresAt');

    if (!user) {
      // Don't reveal account existence for security
      return res.status(200).json({
        success: true,
        message: 'If the email exists in our system, a password reset OTP has been sent.',
      });
    }

    await triggerPasswordResetOtp(user);

    res.status(200).json({
      success: true,
      message: 'Password reset OTP sent to your email',
    });
  } catch (error) {
    next(error);
  }
};

exports.resetPassword = async (req, res, next) => {
  try {
    const { email, otp, newPassword } = req.body;
    const user = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash +otpHash +otpExpiresAt');

    if (!user) {
      return res.status(400).json({ success: false, message: 'Invalid email or OTP' });
    }

    const isValidOtp = await user.compareOtp(otp);
    if (!isValidOtp) {
      return res.status(400).json({ success: false, message: 'Invalid or expired OTP code' });
    }

    const salt = await bcrypt.genSalt(10);
    user.passwordHash = await bcrypt.hash(newPassword, salt);
    user.otpHash = null;
    user.otpExpiresAt = null;
    await user.save();

    res.status(200).json({
      success: true,
      message: 'Password reset successfully. You may now log in with your new password.',
    });
  } catch (error) {
    next(error);
  }
};

exports.getMe = async (req, res, next) => {
  try {
    res.status(200).json({
      success: true,
      data: { user: req.user.toPublicJSON() },
    });
  } catch (error) {
    next(error);
  }
};

exports.updateMe = async (req, res, next) => {
  try {
    const { fullName, preferences, savedDestinations, avatarUrl, coverUrl, bio, hometown, phoneNumber } = req.body;
    const user = req.user;

    if (fullName !== undefined) user.fullName = fullName;
    if (avatarUrl !== undefined) user.avatarUrl = avatarUrl;
    if (coverUrl !== undefined) user.coverUrl = coverUrl;
    if (bio !== undefined) user.bio = bio;
    if (hometown !== undefined) user.hometown = hometown;
    if (phoneNumber !== undefined) user.phoneNumber = phoneNumber;
    if (preferences) user.preferences = { ...user.preferences.toObject(), ...preferences };
    if (savedDestinations !== undefined) user.savedDestinations = savedDestinations;

    await user.save();

    res.status(200).json({
      success: true,
      message: 'Profile updated successfully',
      data: { user: user.toPublicJSON() },
    });
  } catch (error) {
    next(error);
  }
};

// Exposed for reuse by the stakeholder-account-creation flow (see
// stakeholderAdmin.controller.js) — not an HTTP route itself.
exports.triggerPasswordResetOtp = triggerPasswordResetOtp;
