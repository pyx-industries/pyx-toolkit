-- CreateEnum
CREATE TYPE "UserDidKind" AS ENUM ('community', 'business');

-- CreateTable
CREATE TABLE "user_did" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "kind" "UserDidKind" NOT NULL DEFAULT 'community',
    "did" TEXT NOT NULL,
    "slug" TEXT,
    "ri_tenant_id" TEXT NOT NULL,
    "public_key_jwk" JSONB,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rotated_at" TIMESTAMP(3),

    CONSTRAINT "user_did_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "issued_dfr" (
    "id" TEXT NOT NULL,
    "user_did_id" TEXT NOT NULL,
    "credential_id" TEXT,
    "signed_id" TEXT,
    "library_record" JSONB NOT NULL,
    "internal_name" TEXT,
    "credential_name" TEXT,
    "facility_name" TEXT NOT NULL,
    "facility_desc" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMP(3),

    CONSTRAINT "issued_dfr_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "user_did_user_id_is_active_idx" ON "user_did"("user_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "issued_dfr_credential_id_key" ON "issued_dfr"("credential_id");

-- CreateIndex
CREATE UNIQUE INDEX "issued_dfr_signed_id_key" ON "issued_dfr"("signed_id");

-- CreateIndex
CREATE INDEX "issued_dfr_user_did_id_created_at_idx" ON "issued_dfr"("user_did_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "user_did" ADD CONSTRAINT "user_did_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "issued_dfr" ADD CONSTRAINT "issued_dfr_user_did_id_fkey" FOREIGN KEY ("user_did_id") REFERENCES "user_did"("id") ON DELETE CASCADE ON UPDATE CASCADE;
