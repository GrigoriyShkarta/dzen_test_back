import { createHash } from 'node:crypto';
import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface UploadedImageFile {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
  size: number;
}

export interface UploadedImageResult {
  url: string;
  publicId: string;
}

interface CloudinaryCredentials {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  folder: string;
}

export const MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Inspects file magic bytes to verify the buffer is a real JPEG, PNG, or WebP image.
 * Prevents disguised SVG/HTML/script uploads regardless of client-provided MIME type.
 */
export function detectImageMimeFromMagicBytes(
  buffer: Buffer,
): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (!buffer || buffer.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}

@Injectable()
export class CloudinaryService {
  private readonly logger = new Logger(CloudinaryService.name);

  constructor(private readonly configService: ConfigService) {}

  private resolveCredentials(): CloudinaryCredentials | null {
    const folder =
      this.configService.get<string>('CLOUDINARY_FOLDER')?.trim() ||
      'inventory-products';

    const rawUrl = this.configService.get<string>('CLOUDINARY_URL')?.trim();
    if (rawUrl) {
      try {
        const parsed = new URL(rawUrl);
        if (
          parsed.protocol === 'cloudinary:' &&
          parsed.username &&
          parsed.password &&
          parsed.hostname
        ) {
          return {
            cloudName: parsed.hostname,
            apiKey: decodeURIComponent(parsed.username),
            apiSecret: decodeURIComponent(parsed.password),
            folder,
          };
        }
      } catch {
        this.logger.warn('Invalid CLOUDINARY_URL format');
      }
    }

    const cloudName = this.configService
      .get<string>('CLOUDINARY_CLOUD_NAME')
      ?.trim();
    const apiKey = this.configService.get<string>('CLOUDINARY_API_KEY')?.trim();
    const apiSecret = this.configService
      .get<string>('CLOUDINARY_API_SECRET')
      ?.trim();

    if (!cloudName || !apiKey || !apiSecret) {
      return null;
    }

    return { cloudName, apiKey, apiSecret, folder };
  }

  async uploadProductImage(
    file: UploadedImageFile | undefined,
  ): Promise<UploadedImageResult> {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('Image file is required');
    }

    if (
      file.size > MAX_PRODUCT_IMAGE_BYTES ||
      file.buffer.length > MAX_PRODUCT_IMAGE_BYTES
    ) {
      throw new BadRequestException('Image file must not exceed 5 MB');
    }

    const detectedMime = detectImageMimeFromMagicBytes(file.buffer);
    if (!detectedMime) {
      throw new BadRequestException(
        'Unsupported image format. Allowed formats: JPEG, PNG, WebP',
      );
    }

    const credentials = this.resolveCredentials();
    if (!credentials) {
      throw new ServiceUnavailableException(
        'Image upload storage (Cloudinary) is not configured on the server',
      );
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const paramsToSign = `folder=${credentials.folder}&timestamp=${timestamp}${credentials.apiSecret}`;
    const signature = createHash('sha1').update(paramsToSign).digest('hex');

    const formData = new FormData();
    const blob = new Blob([new Uint8Array(file.buffer)], {
      type: detectedMime,
    });
    const extension =
      detectedMime === 'image/png'
        ? 'png'
        : detectedMime === 'image/webp'
          ? 'webp'
          : 'jpg';
    formData.append('file', blob, `product.${extension}`);
    formData.append('api_key', credentials.apiKey);
    formData.append('timestamp', String(timestamp));
    formData.append('folder', credentials.folder);
    formData.append('signature', signature);

    const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(credentials.cloudName)}/image/upload`;

    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        body: formData,
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      this.logger.error(
        `Cloudinary upload network error: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new BadGatewayException('Failed to upload image to cloud storage');
    }

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      this.logger.error(
        `Cloudinary upload failed (${response.status}): ${errorText.slice(0, 300)}`,
      );
      throw new BadGatewayException('Cloud image storage rejected the upload');
    }

    const body = (await response.json()) as {
      secure_url?: string;
      public_id?: string;
    };

    if (!body?.secure_url || !body.secure_url.startsWith('https://')) {
      throw new BadGatewayException(
        'Cloud image storage returned an invalid response',
      );
    }

    return {
      url: body.secure_url,
      publicId: body.public_id ?? '',
    };
  }
}
