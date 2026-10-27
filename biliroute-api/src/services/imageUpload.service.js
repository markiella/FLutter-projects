const { v2: cloudinary } = require('cloudinary');

const FOLDERS = new Set(['destinations', 'events', 'profiles', 'general']);

/** True when the three Cloudinary keys are set in .env. */
function isConfigured() {
  return Boolean(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);
}

function configure() {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

/**
 * Uploads an image held in memory to Cloudinary and returns its permanent https URL.
 * @param {Buffer} buffer the file bytes
 * @param {string} folder one of destinations | events | profiles | general (anything else becomes general)
 */
function uploadImage(buffer, folder = 'general') {
  configure();
  const target = `biliroute/${FOLDERS.has(folder) ? folder : 'general'}`;
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: target, resource_type: 'image' },
      (error, result) => {
        if (error) return reject(error);
        return resolve({ url: result.secure_url, publicId: result.public_id, width: result.width, height: result.height, bytes: result.bytes });
      },
    );
    stream.end(buffer);
  });
}

module.exports = { isConfigured, uploadImage, FOLDERS };
