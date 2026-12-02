CREATE TYPE "PropertyMediaStorageProvider" AS ENUM ('FIREBASE', 'R2');

ALTER TABLE "PropertyImage"
  ALTER COLUMN "imageUrl" DROP NOT NULL,
  ADD COLUMN "storageProvider" "PropertyMediaStorageProvider" NOT NULL DEFAULT 'FIREBASE';

ALTER TABLE "Property"
  ADD COLUMN "videoStorageProvider" "PropertyMediaStorageProvider" NOT NULL DEFAULT 'FIREBASE';
