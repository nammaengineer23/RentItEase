export interface PropertyMediaR2UploadedPart {
  partNumber: number;
  etag: string;
}
export interface PropertyMediaR2MultipartUpload {
  key: string;
  uploadId: string;
  uploadPart(partNumber: number, value: ReadableStream): Promise<PropertyMediaR2UploadedPart>;
  complete(parts: PropertyMediaR2UploadedPart[]): Promise<{ key: string; size: number; httpEtag: string }>;
  abort(): Promise<void>;
}
export interface PropertyMediaR2Bucket {
  createMultipartUpload(key: string, options?: { httpMetadata?: { contentType?: string } }): Promise<PropertyMediaR2MultipartUpload>;
  resumeMultipartUpload(key: string, uploadId: string): PropertyMediaR2MultipartUpload;
  head(key: string): Promise<{ size: number; httpMetadata?: { contentType?: string } } | null>;
}

/** Streams one bounded request body to R2 without buffering the part in Worker memory. */
export async function streamPropertyMediaMultipartPart(input: {
  bucket: PropertyMediaR2Bucket;
  key: string;
  uploadId: string;
  partNumber: number;
  contentLength: number;
  expectedLength: number;
  body: ReadableStream<Uint8Array>;
}): Promise<PropertyMediaR2UploadedPart> {
  if (!Number.isSafeInteger(input.partNumber) || input.partNumber < 1 || input.partNumber > 10_000) {
    throw new Error('INVALID_PART_NUMBER');
  }
  if (!Number.isSafeInteger(input.contentLength) || input.contentLength <= 0 ||
      input.contentLength !== input.expectedLength) throw new Error('INVALID_PART_LENGTH');
  const fixed = new FixedLengthStream(input.expectedLength);
  const pipe = input.body.pipeTo(fixed.writable);
  const upload = input.bucket.resumeMultipartUpload(input.key, input.uploadId)
    .uploadPart(input.partNumber, fixed.readable);
  const [uploadResult, pipeResult] = await Promise.allSettled([upload, pipe]);
  if (uploadResult.status === 'rejected') throw uploadResult.reason;
  if (pipeResult.status === 'rejected') throw pipeResult.reason;
  const part = uploadResult.value;
  if (part.partNumber !== input.partNumber || !part.etag || part.etag.length > 256) {
    throw new Error('INVALID_R2_PART_RECEIPT');
  }
  return part;
}
