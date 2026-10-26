const express = require('express');
const multer = require('multer');
const { protect } = require('../middleware/auth');
const { restrictTo } = require('../middleware/role');
const upload = require('../controllers/upload.controller');

const router = express.Router();

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

// The file is kept in memory and streamed straight to Cloudinary: nothing is written to this server's disk.
const picker = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1 },
  fileFilter: (req, file, cb) => {
    if (ALLOWED.has(file.mimetype)) return cb(null, true);
    return cb(Object.assign(new Error('Only JPG, PNG, WebP or GIF images can be uploaded.'), { statusCode: 400 }));
  },
}).single('image');

const takeFile = (req, res, next) => picker(req, res, (err) => {
  if (!err) return next();
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ success: false, message: 'That image is larger than 5 MB. Choose a smaller one.' });
  }
  return res.status(err.statusCode || 400).json({ success: false, message: err.message });
});

router.post('/image', protect, restrictTo('admin'), takeFile, upload.uploadImage);

module.exports = router;
