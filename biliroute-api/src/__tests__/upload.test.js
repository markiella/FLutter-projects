const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor } = require('./helpers/factories');

jest.mock('../services/imageUpload.service', () => ({
  isConfigured: jest.fn(),
  uploadImage: jest.fn(),
  FOLDERS: new Set(['destinations', 'events', 'general']),
}));
const imageUpload = require('../services/imageUpload.service');

const app = buildApp();
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

let adminToken;
let touristToken;

beforeAll(async () => { await db.startStandalone(); });
afterAll(async () => { await db.stop(); });
beforeEach(async () => {
  await db.clear();
  jest.clearAllMocks();
  imageUpload.isConfigured.mockReturnValue(true);
  imageUpload.uploadImage.mockResolvedValue({ url: 'https://res.cloudinary.com/demo/image/upload/biliroute/destinations/a.png', publicId: 'biliroute/destinations/a' });
  adminToken = tokenFor(await createUser({ role: 'admin' }));
  touristToken = tokenFor(await createUser({ role: 'tourist' }));
});

const post = (token) => request(app).post('/api/v1/uploads/image').set('Authorization', `Bearer ${token}`);

describe('Admin image upload', () => {
  test('uploads an image and returns its Cloudinary URL', async () => {
    const res = await post(adminToken).field('folder', 'destinations').attach('image', PNG, { filename: 'a.png', contentType: 'image/png' });
    expect(res.status).toBe(201);
    expect(res.body.data.url).toMatch(/^https:\/\/res\.cloudinary\.com\//);
    const [buffer, folder] = imageUpload.uploadImage.mock.calls[0];
    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(folder).toBe('destinations');
  });

  test('tourists cannot upload, and a request without a token is refused', async () => {
    expect((await post(touristToken).attach('image', PNG, { filename: 'a.png', contentType: 'image/png' })).status).toBe(403);
    expect((await request(app).post('/api/v1/uploads/image').attach('image', PNG, { filename: 'a.png', contentType: 'image/png' })).status).toBe(401);
    expect(imageUpload.uploadImage).not.toHaveBeenCalled();
  });

  test('refuses files that are not images', async () => {
    const res = await post(adminToken).attach('image', Buffer.from('<script>'), { filename: 'x.html', contentType: 'text/html' });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/JPG, PNG, WebP or GIF/);
    expect(imageUpload.uploadImage).not.toHaveBeenCalled();
  });

  test('refuses an image over 5 MB', async () => {
    const big = Buffer.alloc(5 * 1024 * 1024 + 10, 1);
    const res = await post(adminToken).attach('image', big, { filename: 'big.png', contentType: 'image/png' });
    expect(res.status).toBe(413);
    expect(imageUpload.uploadImage).not.toHaveBeenCalled();
  });

  test('asks for a file when none is sent', async () => {
    const res = await post(adminToken).field('folder', 'events');
    expect(res.status).toBe(400);
  });

  test('explains how to set it up when the Cloudinary keys are missing', async () => {
    imageUpload.isConfigured.mockReturnValue(false);
    const res = await post(adminToken).attach('image', PNG, { filename: 'a.png', contentType: 'image/png' });
    expect(res.status).toBe(503);
    expect(res.body.message).toMatch(/CLOUDINARY_CLOUD_NAME/);
  });
});
