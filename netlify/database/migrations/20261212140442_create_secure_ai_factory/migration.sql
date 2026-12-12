CREATE TABLE "activities" (
	"id" serial PRIMARY KEY,
	"tenant_id" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text NOT NULL,
	"kind" text NOT NULL,
	"actor" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_reviews" (
	"tenant_id" text,
	"id" text,
	"agent_id" text NOT NULL,
	"reviewer" text NOT NULL,
	"scores" jsonb NOT NULL,
	"mandatory_failures" jsonb DEFAULT '[]' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_reviews_pkey" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
CREATE TABLE "agents" (
	"tenant_id" text,
	"id" text,
	"name" text NOT NULL,
	"owner" text NOT NULL,
	"purpose" text NOT NULL,
	"application_id" text,
	"model_id" text,
	"identity" text NOT NULL,
	"identity_verified" boolean DEFAULT false NOT NULL,
	"permissions" jsonb DEFAULT '[]' NOT NULL,
	"approved_tools" jsonb DEFAULT '[]' NOT NULL,
	"authorized_data" jsonb DEFAULT '[]' NOT NULL,
	"policy_id" text,
	"environment" text NOT NULL,
	"business_unit" text NOT NULL,
	"risk" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agents_pkey" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
CREATE TABLE "app_secrets" (
	"key" text PRIMARY KEY,
	"value" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assessment_reviews" (
	"id" serial PRIMARY KEY,
	"tenant_id" text NOT NULL,
	"assessment_id" text NOT NULL,
	"assessment_version" integer NOT NULL,
	"decision" text NOT NULL,
	"reviewer" text NOT NULL,
	"reviewer_role" text NOT NULL,
	"rationale" text NOT NULL,
	"conditions" jsonb DEFAULT '[]' NOT NULL,
	"evidence_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assessments" (
	"tenant_id" text,
	"id" text,
	"name" text NOT NULL,
	"asset_id" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"dimensions" jsonb NOT NULL,
	"gaps" jsonb DEFAULT '[]' NOT NULL,
	"conditions" jsonb DEFAULT '[]' NOT NULL,
	"required_approvals" jsonb DEFAULT '[]' NOT NULL,
	"readiness" integer NOT NULL,
	"residual_risk" text NOT NULL,
	"status" text DEFAULT 'PENDING REVIEW' NOT NULL,
	"reviewer" text,
	"reviewed_at" timestamp with time zone,
	"review_version" integer,
	"evidence_ids" jsonb DEFAULT '[]' NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assessments_pkey" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
CREATE TABLE "assets" (
	"tenant_id" text,
	"id" text,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"provider" text NOT NULL,
	"platform" text NOT NULL,
	"version" text DEFAULT '1.0' NOT NULL,
	"environment" text NOT NULL,
	"owner" text NOT NULL,
	"business_unit" text NOT NULL,
	"classification" text NOT NULL,
	"risk" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"approved" boolean DEFAULT true NOT NULL,
	"last_assessment_at" timestamp with time zone,
	"policy_ids" jsonb DEFAULT '[]' NOT NULL,
	"attributes" jsonb DEFAULT '{}' NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assets_pkey" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" serial PRIMARY KEY,
	"tenant_id" text NOT NULL,
	"actor_id" text NOT NULL,
	"actor_role" text NOT NULL,
	"action" text NOT NULL,
	"entity_type" text,
	"entity_id" text,
	"outcome" text DEFAULT 'success' NOT NULL,
	"details" jsonb DEFAULT '{}' NOT NULL,
	"ip" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "connectors" (
	"tenant_id" text,
	"id" text,
	"status" text DEFAULT 'NOT CONFIGURED' NOT NULL,
	"last_sync_at" timestamp with time zone,
	"last_check_at" timestamp with time zone,
	"last_error" text,
	CONSTRAINT "connectors_pkey" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
CREATE TABLE "controls" (
	"tenant_id" text,
	"id" text,
	"framework" text NOT NULL,
	"ref" text NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"owner" text,
	"status" text DEFAULT 'not_assessed' NOT NULL,
	"mapping_status" text DEFAULT 'NOT ASSESSED' NOT NULL,
	"applicable" boolean DEFAULT true NOT NULL,
	"asset_ids" jsonb DEFAULT '[]' NOT NULL,
	"last_assessed_at" timestamp with time zone,
	CONSTRAINT "controls_pkey" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
CREATE TABLE "decisions" (
	"tenant_id" text,
	"id" text,
	"correlation_id" text NOT NULL,
	"user_id" text,
	"agent_id" text,
	"application_id" text,
	"model_id" text,
	"data_source_id" text,
	"operation" text NOT NULL,
	"tool" text,
	"request_redacted" text NOT NULL,
	"classification" text,
	"policy_id" text,
	"policy_version" integer,
	"decision" text NOT NULL,
	"reasons" jsonb DEFAULT '[]' NOT NULL,
	"steps" jsonb DEFAULT '[]' NOT NULL,
	"detections" jsonb DEFAULT '[]' NOT NULL,
	"advisory" jsonb,
	"executed" boolean DEFAULT false NOT NULL,
	"execution_result" text,
	"approval_status" text,
	"approved_by" text,
	"event_id" text,
	"evidence_id" text,
	"simulated" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "decisions_pkey" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
CREATE TABLE "events" (
	"tenant_id" text,
	"event_id" text,
	"timestamp" timestamp with time zone NOT NULL,
	"source_system" text NOT NULL,
	"asset_id" text,
	"agent_id" text,
	"user_id" text,
	"event_type" text NOT NULL,
	"severity" text NOT NULL,
	"policy_id" text,
	"policy_version" integer,
	"decision" text,
	"description" text NOT NULL,
	"evidence_reference" text,
	"correlation_id" text NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"simulated" boolean DEFAULT true NOT NULL,
	CONSTRAINT "events_pkey" PRIMARY KEY("tenant_id","event_id")
);
--> statement-breakpoint
CREATE TABLE "evidence" (
	"tenant_id" text,
	"id" text,
	"title" text NOT NULL,
	"type" text NOT NULL,
	"source_system" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"content" jsonb DEFAULT '{}' NOT NULL,
	"sha256" text NOT NULL,
	"correlation_id" text,
	"collected_by" text NOT NULL,
	"collected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"simulated" boolean DEFAULT true NOT NULL,
	CONSTRAINT "evidence_pkey" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
CREATE TABLE "findings" (
	"tenant_id" text,
	"id" text,
	"check_key" text,
	"asset_id" text,
	"severity" text NOT NULL,
	"category" text NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"policy_id" text,
	"control_ids" jsonb DEFAULT '[]' NOT NULL,
	"source" text NOT NULL,
	"owner" text,
	"remediation" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"detected_at" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone,
	"correlation_id" text,
	"demo" boolean DEFAULT false NOT NULL,
	CONSTRAINT "findings_pkey" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
CREATE TABLE "investigations" (
	"tenant_id" text,
	"id" text,
	"title" text NOT NULL,
	"kind" text DEFAULT 'investigation' NOT NULL,
	"severity" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"assignee" text,
	"summary" text DEFAULT '' NOT NULL,
	"correlation_id" text,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	CONSTRAINT "investigations_pkey" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
CREATE TABLE "links" (
	"id" serial PRIMARY KEY,
	"tenant_id" text NOT NULL,
	"from_type" text NOT NULL,
	"from_id" text NOT NULL,
	"to_type" text NOT NULL,
	"to_id" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "oidc_states" (
	"state" text PRIMARY KEY,
	"code_verifier" text NOT NULL,
	"nonce" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "policies" (
	"tenant_id" text,
	"id" text,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"owner" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"rules" jsonb NOT NULL,
	"control_ids" jsonb DEFAULT '[]' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text,
	CONSTRAINT "policies_pkey" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
CREATE TABLE "policy_exceptions" (
	"tenant_id" text,
	"id" text,
	"policy_id" text NOT NULL,
	"asset_id" text NOT NULL,
	"justification" text NOT NULL,
	"requested_by" text NOT NULL,
	"approver" text,
	"status" text DEFAULT 'requested' NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "policy_exceptions_pkey" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
CREATE TABLE "policy_versions" (
	"id" serial PRIMARY KEY,
	"tenant_id" text NOT NULL,
	"policy_id" text NOT NULL,
	"version" integer NOT NULL,
	"rules" jsonb NOT NULL,
	"change_note" text DEFAULT '' NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key" text PRIMARY KEY,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "relationships" (
	"id" serial PRIMARY KEY,
	"tenant_id" text NOT NULL,
	"source_id" text NOT NULL,
	"target_id" text NOT NULL,
	"kind" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "remediations" (
	"tenant_id" text,
	"id" text,
	"title" text NOT NULL,
	"finding_id" text,
	"investigation_id" text,
	"owner" text NOT NULL,
	"due_at" timestamp with time zone,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "remediations_pkey" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
CREATE TABLE "reports" (
	"tenant_id" text,
	"id" text,
	"type" text NOT NULL,
	"scope" jsonb DEFAULT '{}' NOT NULL,
	"generated_by" text NOT NULL,
	"sha256" text NOT NULL,
	"demo" boolean DEFAULT true NOT NULL,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reports_pkey" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
CREATE TABLE "risks" (
	"tenant_id" text,
	"id" text,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"category" text NOT NULL,
	"likelihood" integer NOT NULL,
	"impact" integer NOT NULL,
	"residual_likelihood" integer NOT NULL,
	"residual_impact" integer NOT NULL,
	"treatment" text DEFAULT 'mitigate' NOT NULL,
	"owner" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"business_unit" text NOT NULL,
	"asset_ids" jsonb DEFAULT '[]' NOT NULL,
	"control_ids" jsonb DEFAULT '[]' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "risks_pkey" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
CREATE TABLE "tenant_settings" (
	"tenant_id" text PRIMARY KEY,
	"trust_weights" jsonb NOT NULL,
	"framework_scope" jsonb NOT NULL,
	"real_target_testing_enabled" boolean DEFAULT false NOT NULL,
	"demo_mode" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text
);
--> statement-breakpoint
CREATE TABLE "tenants" (
	"id" text PRIMARY KEY,
	"name" text NOT NULL,
	"demo" boolean DEFAULT true NOT NULL,
	"seeded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "test_runs" (
	"tenant_id" text,
	"id" text,
	"test_id" text NOT NULL,
	"target_id" text NOT NULL,
	"target_kind" text DEFAULT 'synthetic' NOT NULL,
	"expected" text NOT NULL,
	"observed" text NOT NULL,
	"passed" boolean NOT NULL,
	"severity" text NOT NULL,
	"recommendation" text NOT NULL,
	"evidence_id" text,
	"finding_id" text,
	"decision_id" text,
	"run_by" text NOT NULL,
	"run_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "test_runs_pkey" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"tenant_id" text,
	"id" text,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"role" text NOT NULL,
	"business_unit" text,
	"status" text DEFAULT 'active' NOT NULL,
	"auth_provider" text DEFAULT 'demo' NOT NULL,
	"oidc_subject" text,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_pkey" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
CREATE TABLE "warden_scans" (
	"tenant_id" text,
	"id" text,
	"asset_id" text NOT NULL,
	"classification" text NOT NULL,
	"detections" jsonb DEFAULT '{}' NOT NULL,
	"sample_redacted" text DEFAULT '' NOT NULL,
	"event_id" text,
	"scanned_by" text NOT NULL,
	"scanned_at" timestamp with time zone DEFAULT now() NOT NULL,
	"simulated" boolean DEFAULT true NOT NULL,
	CONSTRAINT "warden_scans_pkey" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
CREATE INDEX "activities_entity_idx" ON "activities" ("tenant_id","entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "audit_tenant_idx" ON "audit_logs" ("tenant_id","created_at");--> statement-breakpoint
CREATE INDEX "decisions_tenant_created_idx" ON "decisions" ("tenant_id","created_at");--> statement-breakpoint
CREATE INDEX "events_tenant_ts_idx" ON "events" ("tenant_id","timestamp");--> statement-breakpoint
CREATE INDEX "links_from_idx" ON "links" ("tenant_id","from_type","from_id");--> statement-breakpoint
CREATE INDEX "links_to_idx" ON "links" ("tenant_id","to_type","to_id");--> statement-breakpoint
CREATE INDEX "relationships_tenant_idx" ON "relationships" ("tenant_id");