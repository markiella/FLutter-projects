const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor } = require('./helpers/factories');

jest.mock('../services/imageUpload.service', () => ({
  isConfigured: jest.fn(),
  uploadImage: jest.fn(),
  FOLDERS: new Set(['destinations', 'events', 'profiles', 'general']),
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

describe('Profile photo upload (any signed-in user)', () => {
  const postProfile = (token) => request(app).post('/api/v1/uploads/profile-image').set('Authorization', `Bearer ${token}`);
  const User = require('../models/User');

  test('a tourist uploads a profile photo; it is stored and saved on their own profile', async () => {
    const tourist = await createUser({ role: 'tourist' });
    imageUpload.uploadImage.mockResolvedValue({ url: 'https://res.cloudinary.com/demo/image/upload/biliroute/profiles/me.png', publicId: 'biliroute/profiles/me' });
    const res = await postProfile(tokenFor(tourist)).field('kind', 'avatar').attach('image', PNG, { filename: 'me.png', contentType: 'image/png' });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ kind: 'avatar', url: expect.stringContaining('/profiles/me.png') });
    expect(imageUpload.uploadImage.mock.calls[0][1]).toBe('profiles');
    expect((await User.findById(tourist._id)).avatarUrl).toMatch(/profiles\/me\.png$/);
  });

  test('"cover" saves the cover picture, and one user cannot change another user\'s photo', async () => {
    const a = await createUser({ role: 'tourist' });
    const b = await createUser({ role: 'tourist' });
    imageUpload.uploadImage.mockResolvedValue({ url: 'https://res.cloudinary.com/demo/image/upload/biliroute/profiles/cover.png' });
    await postProfile(tokenFor(a)).field('kind', 'cover').attach('image', PNG, { filename: 'c.png', contentType: 'image/png' });
    expect((await User.findById(a._id)).coverUrl).toMatch(/cover\.png$/);
    expect((await User.findById(a._id)).avatarUrl).toBe('');
    expect((await User.findById(b._id)).coverUrl).toBe('');
  });

  test('needs a signed-in user, a real image, and a configured Cloudinary', async () => {
    expect((await request(app).post('/api/v1/uploads/profile-image').attach('image', PNG, { filename: 'a.png', contentType: 'image/png' })).status).toBe(401);
    const token = tokenFor(await createUser({ role: 'tourist' }));
    expect((await postProfile(token).attach('image', Buffer.from('nope'), { filename: 'a.txt', contentType: 'text/plain' })).status).toBe(400);
    expect((await postProfile(token).field('kind', 'avatar')).status).toBe(400);
    imageUpload.isConfigured.mockReturnValue(false);
    expect((await postProfile(token).attach('image', PNG, { filename: 'a.png', contentType: 'image/png' })).status).toBe(503);
  });

  test('the profile update takes the app\'s field names and the new emergency contact', async () => {
    const tourist = await createUser({ role: 'tourist' });
    const res = await request(app).patch('/api/v1/auth/me').set('Authorization', `Bearer ${tokenFor(tourist)}`)
      .send({ profilePic: 'https://x/y.png', coverPic: 'default_blue', location: 'Naval', emergencyContact: 'Ana 0917 000 0000' });
    expect(res.status).toBe(200);
    const saved = await User.findById(tourist._id);
    expect(saved).toMatchObject({ avatarUrl: 'https://x/y.png', coverUrl: 'default_blue', hometown: 'Naval', emergencyContact: 'Ana 0917 000 0000' });
  });
});
