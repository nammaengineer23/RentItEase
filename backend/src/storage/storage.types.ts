/**
 * Storage ownership for property media only.
 *
 * Profile images, chat attachments, and social-media assets intentionally do
 * not use this contract; they remain on their existing storage integrations.
 */
export type PropertyMediaStorageProvider = 'firebase' | 'r2';

export type PropertyMediaKind = 'image' | 'video';

/**
 * Durable provider-aware reference. Persist provider + objectKey together;
 * never persist a signed download URL as the canonical media reference.
 */
export interface PropertyMediaReference {
  provider: PropertyMediaStorageProvider;
  kind: PropertyMediaKind;
  objectKey: string;
}

/**
 * Upload result for new property media. A short-lived read URL, if needed by an
 * API response, must be resolved separately after property authorization.
 */
export interface StoredPropertyMedia extends PropertyMediaReference {}

/**
 * Legacy upload response retained during the staged migration. Existing
 * PropertyImage.publicId and Property.videoPublicId values are Firebase object
 * keys until a provider column/migration explicitly records otherwise.
 */
export interface StoredImage {
  publicId: string;
  imageUrl: string;
}
