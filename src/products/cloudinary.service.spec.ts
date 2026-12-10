import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CloudinaryService,
  detectImageMimeFromMagicBytes,
  MAX_PRODUCT_IMAGE_BYTES,
} from './cloudinary.service';

const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const VALID_JPEG = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
]);
const FAKE_SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>');

function makeConfigService(values: Record<string, string | undefined>) {
  return {
    get: jest.fn((key: string) => values[key]),
  } as unknown as ConfigService;
}

describe('CloudinaryService', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('detects JPEG and PNG magic bytes and rejects SVG/text', () => {
    expect(detectImageMimeFromMagicBytes(VALID_PNG)).toBe('image/png');
    expect(detectImageMimeFromMagicBytes(VALID_JPEG)).toBe('image/jpeg');
    expect(detectImageMimeFromMagicBytes(FAKE_SVG)).toBeNull();
  });

  it('rejects unsupported file formats (e.g. SVG disguised as PNG)', async () => {
    const service = new CloudinaryService(
      makeConfigService({
        CLOUDINARY_CLOUD_NAME: 'demo',
        CLOUDINARY_API_KEY: 'key',
        CLOUDINARY_API_SECRET: 'secret',
      }),
    );

    await expect(
      service.uploadProductImage({
        buffer: FAKE_SVG,
        mimetype: 'image/png',
        originalname: 'evil.png',
        size: FAKE_SVG.length,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects files larger than 5 MB', async () => {
    const service = new CloudinaryService(
      makeConfigService({
        CLOUDINARY_CLOUD_NAME: 'demo',
        CLOUDINARY_API_KEY: 'key',
        CLOUDINARY_API_SECRET: 'secret',
      }),
    );

    await expect(
      service.uploadProductImage({
        buffer: VALID_PNG,
        mimetype: 'image/png',
        originalname: 'huge.png',
        size: MAX_PRODUCT_IMAGE_BYTES + 1,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws 503 when Cloudinary credentials are not configured', async () => {
    const service = new CloudinaryService(makeConfigService({}));

    await expect(
      service.uploadProductImage({
        buffer: VALID_PNG,
        mimetype: 'image/png',
        originalname: 'monitor.png',
        size: VALID_PNG.length,
      }),
    ).rejects.toThrow(ServiceUnavailableException);
  });

  it('uploads valid PNG with signed request and returns Cloudinary secure_url', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          secure_url:
            'https://res.cloudinary.com/demo-cloud/image/upload/v1/inventory-products/mon.png',
          public_id: 'inventory-products/mon',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const service = new CloudinaryService(
      makeConfigService({
        CLOUDINARY_URL: 'cloudinary://mykey:mysecret@demo-cloud',
      }),
    );

    const result = await service.uploadProductImage({
      buffer: VALID_PNG,
      mimetype: 'image/png',
      originalname: 'monitor.png',
      size: VALID_PNG.length,
    });

    expect(result).toEqual({
      url: 'https://res.cloudinary.com/demo-cloud/image/upload/v1/inventory-products/mon.png',
      publicId: 'inventory-products/mon',
    });
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://api.cloudinary.com/v1_1/demo-cloud/image/upload',
      expect.objectContaining({ method: 'POST' }),
    );
  });
});
