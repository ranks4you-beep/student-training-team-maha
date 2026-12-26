import { sqliteTable, text, integer, primaryKey, index, real, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const paths = sqliteTable('paths', { id: integer('id').primaryKey(), name: text('name').notNull() });
export const programs = sqliteTable('programs', { id: integer('id').primaryKey(), pathId: integer('path_id').notNull().references(() => paths.id), name: text('name').notNull() });
export const users = sqliteTable('users', {
  id: text('id').primaryKey(), name: text('name').notNull(), email: text('email').notNull().unique(),
  role: text('role').notNull(), active: integer('active').notNull().default(1),
  passwordHash: text('password_hash').notNull(), credentialVersion: integer('credential_version').notNull().default(1),
  createdAt: text('created_at').notNull(), platformUserId: text('platform_user_id'),
});
export const events = sqliteTable('events', {
  id: text('id').primaryKey(), name: text('name').notNull(), programId: integer('program_id').notNull().references(() => programs.id),
  start: text('start').notNull(), end: text('end').notNull(), schedule: text('schedule').notNull(),
  days: text('days').notNull(), customDates: text('custom_dates').notNull(), timeStart: text('time_start').notNull(), timeEnd: text('time_end').notNull(),
  owner: text('owner').notNull().default(''), status: text('status').notNull(), createdAt: text('created_at').notNull(),
});
export const tasks = sqliteTable('tasks', {
  id: text('id').primaryKey(), title: text('title').notNull(), owner: text('owner').notNull().default(''), due: text('due').notNull(),
  priority: text('priority').notNull(), status: text('status').notNull(), eventId: text('event_id').references(() => events.id, { onDelete: 'set null' }),
  notes: text('notes').notNull().default(''), assigneeId: text('assignee_id').references(() => users.id, { onDelete: 'set null' }),
});
export const documents = sqliteTable('documents', {
  eventId: text('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }), kind: text('kind').notNull(),
  present: integer('present').notNull().default(0), approved: integer('approved').notNull().default(0), url: text('url').notNull().default(''),
}, t => [primaryKey({ columns: [t.eventId, t.kind] })]);
export const auditLogs = sqliteTable('audit_logs', {
  id: integer('id').primaryKey({ autoIncrement: true }), action: text('action').notNull(), entity: text('entity').notNull(), entityId: text('entity_id').notNull(),
  createdAt: text('created_at').notNull(), actorId: text('actor_id').notNull(), actorName: text('actor_name').notNull(),
});
export const sessions = sqliteTable('auth_sessions', {
  tokenHash: text('token_hash').primaryKey(), userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  csrfToken: text('csrf_token').notNull(), expiresAt: integer('expires_at').notNull(), lastSeen: integer('last_seen').notNull(), credentialVersion: integer('credential_version').notNull(),
}, t => [index('sessions_user').on(t.userId)]);
export const attempts = sqliteTable('auth_attempts', { bucket: text('bucket').primaryKey(), windowStart: integer('window_start').notNull(), attempts: integer('attempts').notNull() });
export const settings = sqliteTable('app_settings', { key: text('key').primaryKey(), value: text('value').notNull() });

// Certificate subsystem (additive migration 0001_certificates.sql).
export const certificateTemplates = sqliteTable('certificate_templates', {
 id: text('id').primaryKey(), name: text('name').notNull(), image: text('image').notNull(),
 positions: text('positions').notNull(), createdAt: text('created_at').notNull(), actorId: text('actor_id').notNull(),
});
export const certificateBatches = sqliteTable('certificate_batches', {
 id: text('id').primaryKey(), eventId: text('event_id').references(()=>events.id,{onDelete:'set null'}),
 courseKey: text('course_key').notNull(), title: text('title').notNull(), courseDate:text('course_date').notNull(),
 hours: real('hours').notNull(), threshold: real('threshold').notNull(), templateId:text('template_id').notNull().references(()=>certificateTemplates.id),
 naming:text('naming').notNull(), state:text('state').notNull().default('draft'), createdAt:text('created_at').notNull(),
 actorId:text('actor_id').notNull(), approvedAt:text('approved_at'), approvedBy:text('approved_by'),
});
export const certificateRows = sqliteTable('certificate_rows', {
 id:text('id').primaryKey(),batchId:text('batch_id').notNull().references(()=>certificateBatches.id),
 rowNo:integer('row_no').notNull(),name:text('name').notNull(),email:text('email').notNull(),attendance:real('attendance'),
 eligible:integer('eligible').notNull(),issues:text('issues').notNull(),reference:text('reference').unique(),filename:text('filename'),
 version:integer('version').notNull().default(1),status:text('status').notNull().default('pending'),
 nameKey:text('name_key'),emailKey:text('email_key'),courseKey:text('course_key').notNull(),
},t=>[
 uniqueIndex('certificate_name_once').on(t.courseKey,t.nameKey).where(sql`${t.eligible}=1`),
 uniqueIndex('certificate_email_once').on(t.courseKey,t.emailKey).where(sql`${t.eligible}=1 AND ${t.emailKey} IS NOT NULL`),
 index('certificate_batch_rows').on(t.batchId),
]);
export const certificateFiles = sqliteTable('certificate_files', {
 rowId:text('row_id').notNull().references(()=>certificateRows.id),version:integer('version').notNull(),
 filename:text('filename').notNull(),data:text('data').notNull(),createdAt:text('created_at').notNull(),
},t=>[primaryKey({columns:[t.rowId,t.version]})]);
export const certificateOutlookJobs = sqliteTable('certificate_outlook_jobs', {
 packageId:text('package_id').notNull(),rowId:text('row_id').notNull().references(()=>certificateRows.id),version:integer('version').notNull(),
 tokenHash:text('token_hash').notNull(),sender:text('sender').notNull(),state:text('state').notNull(),
 createdAt:text('created_at').notNull(),expiresAt:text('expires_at').notNull(),updatedAt:text('updated_at').notNull(),
 actorId:text('actor_id').notNull(),actorName:text('actor_name').notNull(),
},t=>[primaryKey({columns:[t.packageId,t.rowId]}),index('certificate_outlook_row').on(t.rowId,t.version)]);
