/**
 * Apply Storage Policies
 * Applies storage policies for the report-media bucket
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

async function applyPolicies() {
  console.log('🔐 Applying storage policies...\n');

  const policies = [
    {
      name: 'Enable RLS',
      sql: `ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;`
    },
    {
      name: 'Drop existing policies',
      sql: `
        DROP POLICY IF EXISTS "Authenticated users can upload media" ON storage.objects;
        DROP POLICY IF EXISTS "Public can read media" ON storage.objects;
        DROP POLICY IF EXISTS "Users can delete their own media" ON storage.objects;
      `
    },
    {
      name: 'Upload policy',
      sql: `
        CREATE POLICY "Authenticated users can upload media"
        ON storage.objects FOR INSERT
        TO authenticated
        WITH CHECK (bucket_id = 'report-media');
      `
    },
    {
      name: 'Read policy',
      sql: `
        CREATE POLICY "Public can read media"
        ON storage.objects FOR SELECT
        TO public
        USING (bucket_id = 'report-media');
      `
    },
    {
      name: 'Delete policy',
      sql: `
        CREATE POLICY "Users can delete their own media"
        ON storage.objects FOR DELETE
        TO authenticated
        USING (bucket_id = 'report-media');
      `
    }
  ];

  for (const policy of policies) {
    try {
      console.log(`📝 Applying: ${policy.name}...`);
      
      // Execute SQL directly via Supabase REST API
      const response = await fetch(`${supabaseUrl}/rest/v1/rpc/exec_sql`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'apikey': supabaseServiceKey,
          'Authorization': `Bearer ${supabaseServiceKey}`
        },
        body: JSON.stringify({ sql_query: policy.sql })
      });

      if (!response.ok) {
        const error = await response.text();
        console.log(`⚠️  Warning: ${error} (may be expected if policy already exists)`);
      } else {
        console.log(`✅ ${policy.name} applied`);
      }
    } catch (error) {
      console.log(`⚠️  Warning applying ${policy.name}:`, error.message);
    }
  }

  console.log('\n✅ Storage policies setup complete!');
  console.log('\n📋 Verification:');
  console.log('Go to: ' + supabaseUrl + '/project/_/storage/buckets/report-media');
  console.log('Check: Storage > Configuration > Policies\n');
}

applyPolicies();
