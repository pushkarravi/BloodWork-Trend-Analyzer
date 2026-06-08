CREATE TABLE "biomarker_explanations" (
	"id" serial PRIMARY KEY NOT NULL,
	"biomarker_name" text NOT NULL,
	"session_id" integer NOT NULL,
	"json_output" jsonb NOT NULL,
	"created_at" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "biomarker_relationships" (
	"id" serial PRIMARY KEY NOT NULL,
	"source_biomarker" text NOT NULL,
	"target_biomarker" text NOT NULL,
	"relationship_type" text NOT NULL,
	"weight" real DEFAULT 0.5 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "blood_test_results" (
	"id" serial PRIMARY KEY NOT NULL,
	"session_id" integer NOT NULL,
	"biomarker_name" text NOT NULL,
	"biomarker_category" text NOT NULL,
	"value" real NOT NULL,
	"unit" text NOT NULL,
	"reference_min" real,
	"reference_max" real,
	"status" text DEFAULT 'normal' NOT NULL,
	"raw_value" real,
	"raw_unit" text,
	"normalized_value" real,
	"normalized_unit" text,
	"canonical_biomarker_id" integer,
	"is_derived" boolean DEFAULT false NOT NULL,
	"outlier_flag" boolean DEFAULT false NOT NULL,
	"outlier_confirmed" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "blood_test_sessions" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" varchar,
	"test_date" timestamp NOT NULL,
	"lab_name" text,
	"notes" text,
	"created_at" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "canonical_biomarkers" (
	"id" serial PRIMARY KEY NOT NULL,
	"canonical_name" text NOT NULL,
	"standard_unit" text NOT NULL,
	"clinical_category" text NOT NULL,
	"aliases" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_at" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "canonical_biomarkers_canonical_name_unique" UNIQUE("canonical_name")
);
--> statement-breakpoint
CREATE TABLE "change_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"session_id" integer NOT NULL,
	"biomarker_name" text NOT NULL,
	"event_type" text NOT NULL,
	"description" text NOT NULL,
	"magnitude" real,
	"created_at" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "derived_metrics" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"required_biomarkers" text[] DEFAULT '{}'::text[] NOT NULL,
	"formula_key" text NOT NULL,
	"output_unit" text NOT NULL,
	"risk_thresholds" jsonb,
	"created_at" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "derived_metrics_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "goals" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" varchar,
	"biomarker_name" text NOT NULL,
	"target_value" real NOT NULL,
	"direction" text NOT NULL,
	"start_value" real,
	"start_date" timestamp,
	"deadline" timestamp,
	"unit" text,
	"notes" text,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updated_at" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "health_stories" (
	"id" serial PRIMARY KEY NOT NULL,
	"session_id" integer NOT NULL,
	"narrative" text NOT NULL,
	"confidence" text,
	"confidence_reason" text,
	"created_at" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "health_stories_session_id_unique" UNIQUE("session_id")
);
--> statement-breakpoint
CREATE TABLE "insight_scores" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" varchar(256) NOT NULL,
	"biomarker_name" text NOT NULL,
	"risk_score" real NOT NULL,
	"rank" integer NOT NULL,
	"confidence_score" real DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "personal_baselines" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" varchar(256) NOT NULL,
	"biomarker_name" text NOT NULL,
	"baseline_value" real NOT NULL,
	"std_deviation" real DEFAULT 0 NOT NULL,
	"num_samples" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session_tags" (
	"id" serial PRIMARY KEY NOT NULL,
	"session_id" integer NOT NULL,
	"tag" text NOT NULL,
	"created_at" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "system_scores" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" varchar(256) NOT NULL,
	"category" text NOT NULL,
	"score" real NOT NULL,
	"biomarker_count" integer DEFAULT 0 NOT NULL,
	"calculated_at" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "timeline_narratives" (
	"id" serial PRIMARY KEY NOT NULL,
	"session_id" integer NOT NULL,
	"narrative_text" text NOT NULL,
	"sentiment" text DEFAULT 'stable' NOT NULL,
	"generated_at" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "timeline_narratives_session_id_unique" UNIQUE("session_id")
);
--> statement-breakpoint
CREATE TABLE "trend_snapshots" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" varchar(256) NOT NULL,
	"biomarker_name" text NOT NULL,
	"slope" real,
	"percent_change" real,
	"trend_classification" text DEFAULT 'stable' NOT NULL,
	"calculated_at" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text,
	"apple_id" text,
	"password_hash" text,
	"username" text,
	"password" text,
	"reset_token" text,
	"reset_token_expiry" timestamp,
	"deleted_at" timestamp,
	"created_at" timestamp DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email"),
	CONSTRAINT "users_apple_id_unique" UNIQUE("apple_id"),
	CONSTRAINT "users_username_unique" UNIQUE("username")
);
--> statement-breakpoint
ALTER TABLE "biomarker_explanations" ADD CONSTRAINT "biomarker_explanations_session_id_blood_test_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."blood_test_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blood_test_results" ADD CONSTRAINT "blood_test_results_session_id_blood_test_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."blood_test_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blood_test_results" ADD CONSTRAINT "blood_test_results_canonical_biomarker_id_canonical_biomarkers_id_fk" FOREIGN KEY ("canonical_biomarker_id") REFERENCES "public"."canonical_biomarkers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blood_test_sessions" ADD CONSTRAINT "blood_test_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "change_events" ADD CONSTRAINT "change_events_session_id_blood_test_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."blood_test_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "health_stories" ADD CONSTRAINT "health_stories_session_id_blood_test_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."blood_test_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insight_scores" ADD CONSTRAINT "insight_scores_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_baselines" ADD CONSTRAINT "personal_baselines_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_tags" ADD CONSTRAINT "session_tags_session_id_blood_test_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."blood_test_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "system_scores" ADD CONSTRAINT "system_scores_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "timeline_narratives" ADD CONSTRAINT "timeline_narratives_session_id_blood_test_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."blood_test_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trend_snapshots" ADD CONSTRAINT "trend_snapshots_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "personal_baselines_user_biomarker_idx" ON "personal_baselines" USING btree ("user_id","biomarker_name");--> statement-breakpoint
CREATE UNIQUE INDEX "system_scores_user_category_idx" ON "system_scores" USING btree ("user_id","category");--> statement-breakpoint
CREATE UNIQUE INDEX "trend_snapshots_user_biomarker_idx" ON "trend_snapshots" USING btree ("user_id","biomarker_name");