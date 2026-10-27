const imageUpload = require('../services/imageUpload.service');

/**
 * Stores the image in req.file on Cloudinary under [folder], then answers with `onSaved(saved)` (default: the saved
 * image itself). Cloudinary problems become a readable 502/503 instead of a bare 500.
 */
async function storeImage(req, res, next, folder, onSaved) {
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
    const saved = await imageUpload.uploadImage(req.file.buffer, folder);
    return res.status(201).json({ success: true, data: onSaved ? await onSaved(saved) : saved });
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
}

/**
 * POST /uploads/image (admin) — multipart field "image", optional body/query "folder".
 * Returns { url } to paste into whatever image field the admin is editing.
 */
exports.uploadImage = (req, res, next) =>
  storeImage(req, res, next, req.body?.folder || req.query?.folder || 'general');

/**
 * POST /uploads/profile-image (any signed-in user) — multipart field "image", body field "kind" = avatar | cover.
 * Stores the picture and saves its address on the user's own profile (avatarUrl or coverUrl).
 */
exports.uploadProfileImage = (req, res, next) => {
  const kind = req.body?.kind === 'cover' ? 'cover' : 'avatar';
  return storeImage(req, res, next, 'profiles', async (saved) => {
    req.user[kind === 'cover' ? 'coverUrl' : 'avatarUrl'] = saved.url;
    await req.user.save();
    return { ...saved, kind, user: req.user.toPublicJSON() };
  });
};
