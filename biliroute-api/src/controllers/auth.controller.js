const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Review = require('../models/Review');
const Notification = require('../models/Notification');
const { recomputeDestinationRating } = require('../services/review.service');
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
// A new code can be requested at most once per this many ms (F1 hardening) — independent of the
// wrong-guess lockout, this throttles how often a fresh code can be MINTED/sent at all.
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;

/** True if a code was sent too recently to send another one yet. */
const isOtpResendThrottled = (user) =>
  Boolean(user.otpLastSentAt && Date.now() - user.otpLastSentAt.getTime() < OTP_RESEND_COOLDOWN_MS);

const triggerPasswordResetOtp = async (user) => {
  if (isOtpResendThrottled(user)) return; // silently no-op — caller already returns its generic message
  const otp = generateOTP();
  const salt = await bcrypt.genSalt(10);
  user.otpHash = await bcrypt.hash(otp, salt);
  user.otpExpiresAt = new Date(Date.now() + (parseInt(process.env.OTP_EXPIRES_MINUTES) || 10) * 60 * 1000);
  user.otpLastSentAt = new Date();
  user.resetOtpAttempts(); // a freshly issued code gets a clean slate of guesses
  await user.save();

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

    user.otpLastSentAt = new Date();
    await user.save();

    const token = generateToken(user._id);

    // Send real email via SMTP / Gmail (dev fallback logs the code only when no SMTP configured)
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
    const user = await User.findById(req.userId).select('+otpHash +otpExpiresAt +otpAttempts +otpLockedUntil');

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (user.emailVerified) {
      return res.status(400).json({ success: false, message: 'Email is already verified' });
    }

    if (user.isOtpLocked()) {
      return res.status(429).json({
        success: false,
        message: 'Too many wrong codes. Try again in 15 minutes, or request a new one.',
      });
    }

    const isValidOtp = await user.compareOtp(otp);
    if (!isValidOtp) {
      await user.recordFailedOtp();
      return res.status(400).json({ success: false, message: 'Invalid or expired OTP code' });
    }

    user.emailVerified = true;
    user.emailVerifiedAt = new Date();
    user.otpHash = null;
    user.otpExpiresAt = null;
    user.resetOtpAttempts();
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
    const user = await User.findById(req.userId).select('+otpHash +otpExpiresAt +otpLastSentAt');
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (user.emailVerified) {
      return res.status(400).json({ success: false, message: 'Email is already verified' });
    }

    if (isOtpResendThrottled(user)) {
      return res.status(429).json({
        success: false,
        message: 'A code was already sent recently. Please wait a moment before requesting another.',
      });
    }

    const otp = generateOTP();
    const salt = await bcrypt.genSalt(10);
    user.otpHash = await bcrypt.hash(otp, salt);
    user.otpExpiresAt = new Date(Date.now() + (parseInt(process.env.OTP_EXPIRES_MINUTES) || 10) * 60 * 1000);
    user.otpLastSentAt = new Date();
    user.resetOtpAttempts();
    await user.save();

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
    const user = await User.findOne({ email: email.toLowerCase() }).select('+otpHash +otpExpiresAt +otpLastSentAt +otpAttempts +otpLockedUntil');

    // Same response whether the account exists, doesn't, or just hit the resend cooldown —
    // varying the message by any of those cases would leak account existence/state.
    if (user) {
      await triggerPasswordResetOtp(user);
    }

    res.status(200).json({
      success: true,
      message: 'If the email exists in our system, a password reset OTP has been sent.',
    });
  } catch (error) {
    next(error);
  }
};

exports.resetPassword = async (req, res, next) => {
  try {
    const { email, otp, newPassword } = req.body;
    const user = await User.findOne({ email: email.toLowerCase() })
      .select('+passwordHash +otpHash +otpExpiresAt +otpAttempts +otpLockedUntil');

    if (!user) {
      return res.status(400).json({ success: false, message: 'Invalid email or OTP' });
    }

    if (user.isOtpLocked()) {
      return res.status(429).json({
        success: false,
        message: 'Too many wrong codes. Try again in 15 minutes, or request a new one.',
      });
    }

    const isValidOtp = await user.compareOtp(otp);
    if (!isValidOtp) {
      await user.recordFailedOtp();
      return res.status(400).json({ success: false, message: 'Invalid or expired OTP code' });
    }

    const salt = await bcrypt.genSalt(10);
    user.passwordHash = await bcrypt.hash(newPassword, salt);
    user.otpHash = null;
    user.otpExpiresAt = null;
    user.resetOtpAttempts();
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
    // The tourist app has called these profilePic, coverPic and location; both names are accepted.
    const { fullName, preferences, savedDestinations, bio, phoneNumber, emergencyContact } = req.body;
    const avatarUrl = req.body.avatarUrl !== undefined ? req.body.avatarUrl : req.body.profilePic;
    const coverUrl = req.body.coverUrl !== undefined ? req.body.coverUrl : req.body.coverPic;
    const hometown = req.body.hometown !== undefined ? req.body.hometown : req.body.location;
    const user = req.user;

    if (fullName !== undefined) user.fullName = fullName;
    if (avatarUrl !== undefined) user.avatarUrl = avatarUrl;
    if (coverUrl !== undefined) user.coverUrl = coverUrl;
    if (bio !== undefined) user.bio = bio;
    if (hometown !== undefined) user.hometown = hometown;
    if (phoneNumber !== undefined) user.phoneNumber = phoneNumber;
    if (emergencyContact !== undefined) user.emergencyContact = emergencyContact;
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

/**
 * PATCH /auth/change-password — a logged-in user changes their own password. Requires the
 * current password (a stolen token alone must not be enough to lock the owner out).
 */
exports.changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const user = await User.findById(req.userId).select('+passwordHash');
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });

    if (!(await user.comparePassword(currentPassword))) {
      return res.status(400).json({ success: false, message: 'Your current password is incorrect' });
    }
    if (currentPassword === newPassword) {
      return res.status(400).json({ success: false, message: 'Choose a new password that is different from your current one' });
    }

    const salt = await bcrypt.genSalt(10);
    user.passwordHash = await bcrypt.hash(newPassword, salt);
    await user.save();

    res.status(200).json({ success: true, message: 'Password changed successfully' });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /auth/me — a tourist permanently deletes their own account (store policy requires an
 * in-app way to do this). Requires their password. Removes the account's personal data: the user
 * document, their reviews (and the destination ratings those fed), and their notifications.
 * Issue reports they filed are kept (they carry a name/email snapshot, no live link) because
 * admins may still be acting on them.
 */
exports.deleteAccount = async (req, res, next) => {
  try {
    const user = await User.findById(req.userId).select('+passwordHash');
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });

    if (!(await user.comparePassword(req.body.password))) {
      return res.status(400).json({ success: false, message: 'Password is incorrect' });
    }

    const reviews = await Review.find({ userId: user._id }).select('destinationId');
    const destinationIds = [...new Set(reviews.map((r) => String(r.destinationId)))];
    await Review.deleteMany({ userId: user._id });
    await Notification.deleteMany({ recipientId: user._id });
    await User.deleteOne({ _id: user._id });
    for (const id of destinationIds) {
      await recomputeDestinationRating(id);
    }

    res.status(200).json({ success: true, message: 'Your account has been deleted' });
  } catch (error) {
    next(error);
  }
};

// Exposed for reuse by the stakeholder-account-creation flow (see
// stakeholderAdmin.controller.js) — not an HTTP route itself.
exports.triggerPasswordResetOtp = triggerPasswordResetOtp;
