const imageUpload = require('../services/imageUpload.service');

/**
 * POST /uploads/image (admin) — multipart field "image", optional body/query "folder".
 * Returns { url } to paste into whatever image field the admin is editing.
 */
exports.uploadImage = async (req, res, next) => {
  try {
    if (!imageUpload.isConfigured()) {
      return res.status(503).json({
        success: false,
        message: 'Image upload is not set up yet: add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET to the API .env and restart the server.',
      });
    }
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Choose an image file to upload (field "image").' });
    }
    const folder = req.body?.folder || req.query?.folder || 'general';
    const saved = await imageUpload.uploadImage(req.file.buffer, folder);
    return res.status(201).json({ success: true, data: saved });
  } catch (err) {
    // Cloudinary rejected the request (wrong cloud name or keys, quota, ...): say so instead of a bare 500.
    if (err && typeof err.http_code === 'number') {
      const wrongKeys = err.http_code === 401 || err.http_code === 403;
      return res.status(502).json({
        success: false,
        message: wrongKeys
          ? `Cloudinary refused the keys (${err.message}). Check CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET in the API .env, then restart the server.`
          : `Cloudinary could not store the image: ${err.message}`,
      });
    }
    return next(err);
  }
};
