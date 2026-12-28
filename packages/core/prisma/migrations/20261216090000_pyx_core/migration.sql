-- CreateTable
CREATE TABLE "user_profile" (
    "id" TEXT NOT NULL,
    "zitadel_sub" TEXT,
    "email" TEXT NOT NULL,
    "username" TEXT,
    "display_name" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_profile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_profile_zitadel_sub_key" ON "user_profile"("zitadel_sub");

-- CreateIndex
CREATE UNIQUE INDEX "user_profile_email_key" ON "user_profile"("email");

-- CreateIndex
CREATE UNIQUE INDEX "user_profile_username_key" ON "user_profile"("username");
