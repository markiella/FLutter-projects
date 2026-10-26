const express = require('express');
const router = express.Router();
const authController = require('../controllers/auth.controller');
const { protect } = require('../middleware/auth');
const { loginLimiter, passwordResetLimiter } = require('../middleware/rateLimit');
const validate = require('../middleware/validate');
const { restrictTo } = require('../middleware/role');
const { changePasswordValidation, deleteAccountValidation } = require('../validators/support.validator');
const {
  registerValidation,
  loginValidation,
  otpValidation,
  resetPasswordValidation,
} = require('../validators/auth.validator');

router.post('/register', registerValidation, validate, authController.register);
router.post('/login', loginLimiter, loginValidation, validate, authController.login);
router.post('/verify-email', protect, otpValidation, validate, authController.verifyEmail);
router.post('/resend-otp', protect, authController.resendOtp);
router.post('/forgot-password', passwordResetLimiter, authController.forgotPassword);
router.post('/reset-password', passwordResetLimiter, resetPasswordValidation, validate, authController.resetPassword);

router.get('/me', protect, authController.getMe);
router.patch('/me', protect, authController.updateMe);
router.patch('/change-password', protect, changePasswordValidation, validate, authController.changePassword);
router.delete('/me', protect, restrictTo('tourist'), deleteAccountValidation, validate, authController.deleteAccount);

module.exports = router;
