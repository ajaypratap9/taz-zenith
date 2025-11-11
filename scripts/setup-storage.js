/**
 * Setup Supabase Storage Bucket
 * Creates the report-media bucket with proper policies
 */

require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseServiceKey) {
  console.error('❌ Error: Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseServiceKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
});

async function setupStorage() {
  console.log('🚀 Setting up Supabase Storage...\n');

  try {
    // Check if bucket exists
    console.log('1️⃣ Checking if report-media bucket exists...');
    const { data: buckets, error: listError } = await supabase.storage.listBuckets();
    
    if (listError) {
      console.error('❌ Error listing buckets:', listError.message);
      throw listError;
    }

    const bucketExists = buckets.some(bucket => bucket.name === 'report-media');

    if (bucketExists) {
      console.log('✅ Bucket "report-media" already exists\n');
    } else {
      // Create bucket
      console.log('📦 Creating bucket "report-media"...');
      const { data: bucket, error: createError } = await supabase.storage.createBucket('report-media', {
        public: true, // Public read access
        fileSizeLimit: 10485760, // 10MB limit
        allowedMimeTypes: ['image/jpeg', 'image/png', 'image/jpg', 'image/gif', 'video/mp4', 'video/quicktime']
      });

      if (createError) {
        console.error('❌ Error creating bucket:', createError.message);
        throw createError;
      }

      console.log('✅ Bucket "report-media" created successfully\n');
    }

    // Set up storage policies
    console.log('2️⃣ Setting up storage policies...');
    
    const policies = `
-- Policy for authenticated users to upload
CREATE POLICY IF NOT EXISTS "Authenticated users can upload media"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'report-media');

-- Policy for public read access
CREATE POLICY IF NOT EXISTS "Public can read media"
ON storage.objects FOR SELECT
TO public
USING (bucket_id = 'report-media');

-- Policy for users to delete their own media
CREATE POLICY IF NOT EXISTS "Users can delete their own media"
ON storage.objects FOR DELETE
TO authenticated
USING (bucket_id = 'report-media');
`;

    console.log('📝 SQL policies to apply:');
    console.log(policies);
    console.log('\n⚠️  Note: Storage policies need to be applied via Supabase Dashboard or SQL Editor');
    console.log('Go to: ' + supabaseUrl + '/project/_/storage/buckets/report-media');
    console.log('Or SQL Editor: ' + supabaseUrl + '/project/_/sql\n');

    console.log('✅ Storage setup complete!\n');
    console.log('📋 Next steps:');
    console.log('1. Go to Supabase Dashboard > Storage > Policies');
    console.log('2. Apply the policies shown above, or');
    console.log('3. Use the SQL Editor to run the policy SQL\n');

  } catch (error) {
    console.error('❌ Setup failed:', error.message);
    process.exit(1);
  }
}

setupStorage();
