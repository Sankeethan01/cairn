/**
 * Hand-written, idempotent migrations. Every statement is safe to run on every boot.
 *
 * Tenant isolation: tenant tables have Row Level Security FORCED, and the app only touches them
 * through withTenant() (see tenant.ts), which switches to the non-superuser role `app_user` and sets
 * `app.tenant_id` for the transaction. A query with no WHERE clause still only sees one tenant.
 */
export const MIGRATIONS: string[] = [
  `CREATE EXTENSION IF NOT EXISTS vector`,
  `DO $$ BEGIN
     IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_user') THEN CREATE ROLE app_user NOLOGIN; END IF;
   END $$`,
  `CREATE TABLE IF NOT EXISTS users (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     email text NOT NULL UNIQUE,
     name text,
     password_hash text,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS tenants (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     name text NOT NULL,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS memberships (
     user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
     role text NOT NULL CHECK (role IN ('owner','admin','member')),
     PRIMARY KEY (user_id, tenant_id)
   )`,
  `CREATE TABLE IF NOT EXISTS documents (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
     title text NOT NULL,
     content text NOT NULL,
     created_by uuid REFERENCES users(id) ON DELETE SET NULL,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS chunks (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
     document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
     ord integer NOT NULL,
     content text NOT NULL,
     embedder text NOT NULL,
     embedding vector(256) NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS qa_log (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
     user_id uuid REFERENCES users(id) ON DELETE SET NULL,
     question text NOT NULL,
     answer text NOT NULL,
     sources jsonb NOT NULL,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE INDEX IF NOT EXISTS documents_tenant_idx ON documents (tenant_id)`,
  `CREATE INDEX IF NOT EXISTS chunks_tenant_idx ON chunks (tenant_id, document_id)`,
  `CREATE INDEX IF NOT EXISTS chunks_embedding_idx ON chunks USING hnsw (embedding vector_cosine_ops)`,
  `GRANT USAGE ON SCHEMA public TO app_user`,
  `GRANT SELECT, INSERT, UPDATE, DELETE ON documents, chunks, qa_log TO app_user`,
  `GRANT SELECT ON tenants TO app_user`,
  ...["documents", "chunks", "qa_log"].flatMap((t) => [
    `ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY`,
    `ALTER TABLE ${t} FORCE ROW LEVEL SECURITY`,
    `DROP POLICY IF EXISTS tenant_isolation ON ${t}`,
    `CREATE POLICY tenant_isolation ON ${t}
       USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
       WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)`,
  ]),
];
