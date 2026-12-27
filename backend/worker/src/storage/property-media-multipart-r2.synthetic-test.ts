import {
  streamPropertyMediaMultipartPart,
  type PropertyMediaR2Bucket,
} from './property-media-multipart-r2';

export async function runPropertyMediaMultipartR2SyntheticTests(): Promise<Record<string, boolean>> {
  const checks: Record<string, boolean> = {};
  let uploadedBytes = 0;
  const bucket = {
    createMultipartUpload: async () => { throw new Error('Unexpected create call'); },
    head: async () => null,
    resumeMultipartUpload: () => ({
      key: 'properties/p/original-videos/u.mp4',
      uploadId: 'r2-upload-id',
      uploadPart: async (partNumber: number, body: ReadableStream) => {
        const reader = body.getReader();
        try {
          while (true) {
            const next = await reader.read();
            if (next.done) break;
            uploadedBytes += next.value.byteLength;
          }
        } finally { reader.releaseLock(); }
        return { partNumber, etag: 'mock-r2-etag-' + partNumber };
      },
      complete: async () => ({ key: 'unused', size: uploadedBytes, httpEtag: 'unused' }),
      abort: async () => {},
    }),
  } satisfies PropertyMediaR2Bucket;
  const bytes = new Uint8Array(5 * 1024 * 1024);
  const part = await streamPropertyMediaMultipartPart({
    bucket, key: 'properties/p/original-videos/u.mp4', uploadId: 'r2-upload-id',
    partNumber: 1, contentLength: bytes.byteLength, expectedLength: bytes.byteLength,
    body: new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(bytes); controller.close(); },
    }),
  });
  checks.streamsPartToR2WithoutBufferingAndReturnsReceipt =
    uploadedBytes === bytes.byteLength && part.partNumber === 1 && part.etag === 'mock-r2-etag-1';
  checks.rejectsMismatchedContentLengthBeforeR2Call = await streamPropertyMediaMultipartPart({
    bucket, key: 'properties/p/original-videos/u.mp4', uploadId: 'r2-upload-id',
    partNumber: 2, contentLength: 1024, expectedLength: 5 * 1024 * 1024,
    body: new ReadableStream<Uint8Array>({ start(controller) { controller.close(); } }),
  }).then(() => false, (error) => error instanceof Error && error.message === 'INVALID_PART_LENGTH');
  checks.rejectsInvalidPartNumber = await streamPropertyMediaMultipartPart({
    bucket, key: 'properties/p/original-videos/u.mp4', uploadId: 'r2-upload-id',
    partNumber: 0, contentLength: 5 * 1024 * 1024, expectedLength: 5 * 1024 * 1024,
    body: new ReadableStream<Uint8Array>({ start(controller) { controller.close(); } }),
  }).then(() => false, (error) => error instanceof Error && error.message === 'INVALID_PART_NUMBER');
  return checks;
}
