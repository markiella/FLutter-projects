const express = require('express');
const { protect } = require('../middleware/auth');
const { restrictTo } = require('../middleware/role');
const { takeImage } = require('../middleware/imagePicker');
const { uploadLimiter } = require('../middleware/rateLimit');
const upload = require('../controllers/upload.controller');

const router = express.Router();

// Admin: any image field in the admin web.
router.post('/image', protect, restrictTo('admin'), takeImage, upload.uploadImage);

// Any signed-in user: their own profile photo or cover (body field "kind": avatar | cover).
router.post('/profile-image', protect, uploadLimiter, takeImage, upload.uploadProfileImage);

module.exports = router;
