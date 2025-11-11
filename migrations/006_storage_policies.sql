-- ========================================================================
-- Storage Policies for report-media bucket
-- ========================================================================
-- 
-- ISSUE: Mobile app gets "new row violates row-level security policy"
-- CAUSE: RLS is enabled on storage.objects but no policies exist
-- 
-- SOLUTION: Apply these policies in Supabase Dashboard
-- 
-- ========================================================================

-- METHOD 1: Via Supabase Dashboard (RECOMMENDED - No SQL needed!)
-- ========================================================================
-- 
-- 1. Go to: https://supabase.com/dashboard/project/wittfwfbghaveaucwfpy/storage/policies
-- 2. Select the "report-media" bucket
-- 3. Click "New Policy" button three times to add these policies:
-- 
-- POLICY 1: Allow authenticated users to upload
--   • Policy name: Allow authenticated uploads
--   • Allowed operation: INSERT
--   • Target roles: authenticated
--   • Policy definition (WITH CHECK): bucket_id = 'report-media'
-- 
-- POLICY 2: Allow public to read files  
--   • Policy name: Allow public reads
--   • Allowed operation: SELECT
--   • Target roles: public
--   • Policy definition (USING): bucket_id = 'report-media'
-- 
-- POLICY 3: Allow users to delete their files
--   • Policy name: Allow authenticated deletes
--   • Allowed operation: DELETE
--   • Target roles: authenticated
--   • Policy definition (USING): bucket_id = 'report-media'
-- 
-- ========================================================================

-- METHOD 2: Via SQL Editor (Requires Postgres owner role)
-- ========================================================================
-- 
-- Go to: https://supabase.com/dashboard/project/wittfwfbghaveaucwfpy/sql/new
-- 
-- Then run these commands:

-- Step 1: Drop any existing policies (if any)
DROP POLICY IF EXISTS "Allow authenticated uploads" ON storage.objects;
DROP POLICY IF EXISTS "Allow public reads" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated deletes" ON storage.objects;

-- Step 2: Create INSERT policy (for uploads)
CREATE POLICY "Allow authenticated uploads"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'report-media');

-- Step 3: Create SELECT policy (for reads)
CREATE POLICY "Allow public reads"
ON storage.objects FOR SELECT
TO public
USING (bucket_id = 'report-media');

-- Step 4: Create DELETE policy (for deletes)
CREATE POLICY "Allow authenticated deletes"
ON storage.objects FOR DELETE
TO authenticated
USING (bucket_id = 'report-media');

-- Step 5: Verify policies were created
SELECT 
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual
FROM pg_policies
WHERE tablename = 'objects'
  AND schemaname = 'storage'
ORDER BY policyname;

-- ========================================================================
-- Expected Output:
-- ========================================================================
-- You should see 3 policies:
-- 1. Allow authenticated deletes  | DELETE | {authenticated}
-- 2. Allow authenticated uploads  | INSERT | {authenticated}
-- 3. Allow public reads           | SELECT | {public}
-- ========================================================================
