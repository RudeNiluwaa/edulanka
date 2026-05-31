import { v2 as cloudinary } from 'cloudinary';
import { env } from './env';

cloudinary.config({
  cloud_name: env.CLOUDINARY_CLOUD_NAME,
  api_key: env.CLOUDINARY_API_KEY,
  api_secret: env.CLOUDINARY_API_SECRET,
  secure: true,
});

export { cloudinary };

export const uploadFolders = {
  PROFILE_PHOTOS: 'edulanka/profiles',
  NIC_DOCS: 'edulanka/verification/nic',
  CERTIFICATES: 'edulanka/verification/certificates',
  TEACHING_VIDEOS: 'edulanka/videos',
  HOMEWORK: 'edulanka/homework',
  MESSAGES: 'edulanka/messages',
} as const;

export async function deleteCloudinaryFile(publicId: string): Promise<void> {
  try {
    await cloudinary.uploader.destroy(publicId);
  } catch (error) {
    console.error('Cloudinary delete error:', error);
  }
}

export async function uploadToCloudinary(
  filePath: string,
  folder: string,
  options: Record<string, unknown> = {}
): Promise<{ url: string; publicId: string }> {
  const result = await cloudinary.uploader.upload(filePath, {
    folder,
    ...options,
  });
  return { url: result.secure_url, publicId: result.public_id };
}
