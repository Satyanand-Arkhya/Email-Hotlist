-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'USER');

-- CreateEnum
CREATE TYPE "RecipientStatus" AS ENUM ('PENDING', 'SENT', 'FAILED', 'BOUNCED');

-- CreateEnum
CREATE TYPE "BounceReason" AS ENUM ('BOUNCED', 'NOT_FOUND');

-- CreateEnum
CREATE TYPE "ActivityAction" AS ENUM ('LOGIN', 'LOGOUT', 'LOGIN_CODE_SENT', 'PASSWORD_RESET_SENT', 'PASSWORD_SET', 'LOGIN_SENT', 'LIST_CREATED', 'LIST_RENAMED', 'LIST_DELETED', 'ADDRESSES_ADDED', 'ADDRESS_REMOVED', 'EMAIL_SENT', 'FAILED_DELETED', 'AUTO_BOUNCED', 'USER_ADDED', 'USER_UPDATED', 'USER_STATUS');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "passwordHash" VARCHAR(255) NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'USER',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" CHAR(64) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "ipAddress" VARCHAR(45),
    "userAgent" VARCHAR(512),

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoginCode" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "pendingTokenHash" CHAR(64) NOT NULL,
    "codeHash" CHAR(64) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "usedAt" TIMESTAMPTZ(3),
    "invalidatedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoginCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PasswordResetToken" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" CHAR(64) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "usedAt" TIMESTAMPTZ(3),
    "invalidatedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PasswordResetToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MailingList" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "categoryName" VARCHAR(100) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),
    "deletedById" UUID,

    CONSTRAINT "MailingList_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MailingListEmail" (
    "id" UUID NOT NULL,
    "mailingListId" UUID NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "name" VARCHAR(200),
    "bouncedAt" TIMESTAMPTZ(3),
    "bounceReason" "BounceReason",
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),
    "deletedById" UUID,

    CONSTRAINT "MailingListEmail_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Email" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "subject" VARCHAR(200) NOT NULL,
    "body" TEXT NOT NULL,
    "bodyText" TEXT NOT NULL,
    "sendToAll" BOOLEAN NOT NULL DEFAULT false,
    "recipientCount" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Email_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailMailingList" (
    "emailId" UUID NOT NULL,
    "mailingListId" UUID NOT NULL,

    CONSTRAINT "EmailMailingList_pkey" PRIMARY KEY ("emailId","mailingListId")
);

-- CreateTable
CREATE TABLE "EmailRecipient" (
    "id" UUID NOT NULL,
    "emailId" UUID NOT NULL,
    "toAddress" VARCHAR(254) NOT NULL,
    "status" "RecipientStatus" NOT NULL DEFAULT 'PENDING',
    "sentAt" TIMESTAMPTZ(3),
    "error" VARCHAR(1000),
    "providerMessageId" VARCHAR(255),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "EmailRecipient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RemovedEmail" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "mailingListId" UUID NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "reason" "BounceReason" NOT NULL,
    "emailId" UUID NOT NULL,
    "removedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RemovedEmail_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityLog" (
    "id" UUID NOT NULL,
    "actorId" UUID,
    "subjectUserId" UUID,
    "action" "ActivityAction" NOT NULL,
    "details" VARCHAR(2000) NOT NULL,
    "entityType" VARCHAR(40),
    "entityId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "LoginCode_pendingTokenHash_key" ON "LoginCode"("pendingTokenHash");

-- CreateIndex
CREATE INDEX "LoginCode_userId_createdAt_idx" ON "LoginCode"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PasswordResetToken_tokenHash_key" ON "PasswordResetToken"("tokenHash");

-- CreateIndex
CREATE INDEX "PasswordResetToken_userId_createdAt_idx" ON "PasswordResetToken"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "MailingList_userId_deletedAt_idx" ON "MailingList"("userId", "deletedAt");

-- CreateIndex
CREATE INDEX "MailingListEmail_mailingListId_deletedAt_idx" ON "MailingListEmail"("mailingListId", "deletedAt");

-- CreateIndex
CREATE INDEX "MailingListEmail_email_idx" ON "MailingListEmail"("email");

-- CreateIndex
CREATE INDEX "Email_userId_createdAt_idx" ON "Email"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "EmailMailingList_mailingListId_idx" ON "EmailMailingList"("mailingListId");

-- CreateIndex
CREATE UNIQUE INDEX "EmailRecipient_providerMessageId_key" ON "EmailRecipient"("providerMessageId");

-- CreateIndex
CREATE INDEX "EmailRecipient_emailId_status_idx" ON "EmailRecipient"("emailId", "status");

-- CreateIndex
CREATE INDEX "EmailRecipient_status_idx" ON "EmailRecipient"("status");

-- CreateIndex
CREATE UNIQUE INDEX "EmailRecipient_emailId_toAddress_key" ON "EmailRecipient"("emailId", "toAddress");

-- CreateIndex
CREATE INDEX "RemovedEmail_userId_removedAt_idx" ON "RemovedEmail"("userId", "removedAt");

-- CreateIndex
CREATE INDEX "RemovedEmail_mailingListId_idx" ON "RemovedEmail"("mailingListId");

-- CreateIndex
CREATE INDEX "RemovedEmail_emailId_idx" ON "RemovedEmail"("emailId");

-- CreateIndex
CREATE INDEX "ActivityLog_subjectUserId_createdAt_idx" ON "ActivityLog"("subjectUserId", "createdAt");

-- CreateIndex
CREATE INDEX "ActivityLog_actorId_createdAt_idx" ON "ActivityLog"("actorId", "createdAt");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoginCode" ADD CONSTRAINT "LoginCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PasswordResetToken" ADD CONSTRAINT "PasswordResetToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MailingList" ADD CONSTRAINT "MailingList_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MailingList" ADD CONSTRAINT "MailingList_deletedById_fkey" FOREIGN KEY ("deletedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MailingListEmail" ADD CONSTRAINT "MailingListEmail_mailingListId_fkey" FOREIGN KEY ("mailingListId") REFERENCES "MailingList"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MailingListEmail" ADD CONSTRAINT "MailingListEmail_deletedById_fkey" FOREIGN KEY ("deletedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Email" ADD CONSTRAINT "Email_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailMailingList" ADD CONSTRAINT "EmailMailingList_emailId_fkey" FOREIGN KEY ("emailId") REFERENCES "Email"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailMailingList" ADD CONSTRAINT "EmailMailingList_mailingListId_fkey" FOREIGN KEY ("mailingListId") REFERENCES "MailingList"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailRecipient" ADD CONSTRAINT "EmailRecipient_emailId_fkey" FOREIGN KEY ("emailId") REFERENCES "Email"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RemovedEmail" ADD CONSTRAINT "RemovedEmail_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RemovedEmail" ADD CONSTRAINT "RemovedEmail_mailingListId_fkey" FOREIGN KEY ("mailingListId") REFERENCES "MailingList"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RemovedEmail" ADD CONSTRAINT "RemovedEmail_emailId_fkey" FOREIGN KEY ("emailId") REFERENCES "Email"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityLog" ADD CONSTRAINT "ActivityLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityLog" ADD CONSTRAINT "ActivityLog_subjectUserId_fkey" FOREIGN KEY ("subjectUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- =====================================================================================
-- Rules Prisma can't express in schema.prisma (PRD §5, §8). Hand-written; keep in sync.
-- =====================================================================================

-- Emails are stored in one standard form: lower case, no spaces.
ALTER TABLE "User" ADD CONSTRAINT "User_email_normalised" CHECK ("email" = lower("email") AND "email" !~ '\s');
ALTER TABLE "MailingListEmail" ADD CONSTRAINT "MailingListEmail_email_normalised" CHECK ("email" = lower("email") AND "email" !~ '\s');
ALTER TABLE "EmailRecipient" ADD CONSTRAINT "EmailRecipient_toAddress_normalised" CHECK ("toAddress" = lower("toAddress") AND "toAddress" !~ '\s');
ALTER TABLE "RemovedEmail" ADD CONSTRAINT "RemovedEmail_email_normalised" CHECK ("email" = lower("email") AND "email" !~ '\s');

-- No blank names.
ALTER TABLE "User" ADD CONSTRAINT "User_name_not_blank" CHECK (btrim("name") <> '');
ALTER TABLE "MailingList" ADD CONSTRAINT "MailingList_categoryName_not_blank" CHECK (btrim("categoryName") <> '');
ALTER TABLE "Email" ADD CONSTRAINT "Email_subject_not_blank" CHECK (btrim("subject") <> '');

-- Counters stay in range.
ALTER TABLE "Email" ADD CONSTRAINT "Email_recipientCount_non_negative" CHECK ("recipientCount" >= 0);
ALTER TABLE "LoginCode" ADD CONSTRAINT "LoginCode_attempts_range" CHECK ("attempts" BETWEEN 0 AND 5);

-- Soft-delete fields are set together.
ALTER TABLE "MailingList" ADD CONSTRAINT "MailingList_deleted_pair" CHECK (("deletedAt" IS NULL) = ("deletedById" IS NULL));
ALTER TABLE "MailingListEmail" ADD CONSTRAINT "MailingListEmail_deleted_pair" CHECK (("deletedAt" IS NULL) = ("deletedById" IS NULL));
ALTER TABLE "MailingListEmail" ADD CONSTRAINT "MailingListEmail_bounce_pair" CHECK (("bouncedAt" IS NULL) = ("bounceReason" IS NULL));

-- Unique among rows that aren't deleted (PRD §5.2, §8): category names per user (any case), addresses per list.
CREATE UNIQUE INDEX "MailingList_user_category_live_key"
  ON "MailingList" ("userId", lower("categoryName")) WHERE "deletedAt" IS NULL;
CREATE UNIQUE INDEX "MailingListEmail_list_email_live_key"
  ON "MailingListEmail" ("mailingListId", "email") WHERE "deletedAt" IS NULL;

-- ActivityLog is append-only for everyone (PRD §5.4): entries can't be changed or deleted.
CREATE FUNCTION activity_log_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'ActivityLog is append-only: % is not allowed', TG_OP USING ERRCODE = 'insufficient_privilege';
END;
$$;
CREATE TRIGGER "ActivityLog_no_update_delete" BEFORE UPDATE OR DELETE ON "ActivityLog"
  FOR EACH ROW EXECUTE FUNCTION activity_log_append_only();
CREATE TRIGGER "ActivityLog_no_truncate" BEFORE TRUNCATE ON "ActivityLog"
  FOR EACH STATEMENT EXECUTE FUNCTION activity_log_append_only();

-- Least-privilege role for the running app (PRD §8). Created without login here; `pnpm db:app-role`
-- gives it a password from DATABASE_URL. Migrations keep running as the owner.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'email_portal_app') THEN
    CREATE ROLE email_portal_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
END
$$;
GRANT USAGE ON SCHEMA public TO email_portal_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO email_portal_app;
-- Prisma's own bookkeeping table is off-limits to the app (absent in Prisma's shadow database).
DO $$
BEGIN
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    REVOKE ALL ON "_prisma_migrations" FROM email_portal_app;
  END IF;
END
$$;
REVOKE UPDATE, DELETE, TRUNCATE ON "ActivityLog" FROM email_portal_app;
-- Tables added by later migrations get the same rights automatically (revoke explicitly where needed).
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO email_portal_app;
