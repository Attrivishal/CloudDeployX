-- AlterTable
ALTER TABLE "repositories" ADD COLUMN     "analysis_started_at" TIMESTAMP(3),
ADD COLUMN     "evidence_json" JSONB,
ADD COLUMN     "findings_json" JSONB,
ADD COLUMN     "last_job_id" TEXT;
