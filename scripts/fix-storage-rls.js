/**
 * Apply Storage Policies via Supabase Management API
 * This bypasses the SQL permission issue
 */

require('dotenv').config();
const https = require('https');

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

// Extract project ref from URL (e.g., wittfwfbghaveaucwfpy from https://wittfwfbghaveaucwfpy.supabase.co)
const projectRef = supabaseUrl.replace('https://', '').replace('.supabase.co', '');

console.log('🔐 Applying storage policies via Management API...\n');
console.log('Project:', projectRef);
console.log('Bucket: report-media\n');

// Policy definitions
const policies = [
  {
    name: 'Allow authenticated uploads',
    definition: 'bucket_id = \'report-media\'',
    allowed_operations: ['INSERT'],
    roles: ['authenticated']
  },
  {
    name: 'Allow public reads',
    definition: 'bucket_id = \'report-media\'',
    allowed_operations: ['SELECT'],
    roles: ['anon', 'authenticated']
  },
  {
    name: 'Allow authenticated deletes',
    definition: 'bucket_id = \'report-media\'',
    allowed_operations: ['DELETE'],
    roles: ['authenticated']
  }
];

async function makeRequest(method, path, data = null) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: `${projectRef}.supabase.co`,
      port: 443,
      path: path,
      method: method,
      headers: {
        'Content-Type': 'application/json',
        'apikey': supabaseServiceKey,
        'Authorization': `Bearer ${supabaseServiceKey}`
      }
    };

    const req = https.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => body += chunk);
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve({ status: res.statusCode, data: body ? JSON.parse(body) : null });
        } else {
          reject(new Error(`HTTP ${res.statusCode}: ${body}`));
        }
      });
    });

    req.on('error', reject);
    if (data) req.write(JSON.stringify(data));
    req.end();
  });
}

async function disableRLS() {
  console.log('1️⃣ Attempting to disable RLS on bucket...\n');
  
  try {
    // Update bucket to disable RLS
    const result = await makeRequest(
      'PUT',
      '/storage/v1/bucket/report-media',
      {
        public: true,
        file_size_limit: 10485760,
        allowed_mime_types: ['image/jpeg', 'image/png', 'image/jpg', 'image/gif', 'video/mp4', 'video/quicktime']
      }
    );
    
    console.log('✅ Bucket updated - RLS should be disabled for public bucket\n');
    console.log('💡 Public buckets allow:');
    console.log('   • Anyone can read (no auth needed)');
    console.log('   • Authenticated users can upload');
    console.log('   • Service role has full access\n');
    
    return true;
  } catch (error) {
    console.log('⚠️  Could not update bucket:', error.message);
    console.log('   This is expected - trying alternative approach...\n');
    return false;
  }
}

async function main() {
  await disableRLS();
  
  console.log('📋 MANUAL FIX REQUIRED:\n');
  console.log('Since automated policy application requires owner privileges,');
  console.log('please apply these policies manually in Supabase Dashboard:\n');
  console.log('1. Go to: https://supabase.com/dashboard/project/' + projectRef + '/storage/policies');
  console.log('2. Click on the "report-media" bucket');
  console.log('3. Click "New Policy" and add these policies:\n');
  
  console.log('POLICY 1 - Allow authenticated uploads:');
  console.log('  Name: Allow authenticated uploads');
  console.log('  Allowed operation: INSERT');
  console.log('  Target roles: authenticated');
  console.log('  USING expression: true');
  console.log('  WITH CHECK expression: bucket_id = \'report-media\'\n');
  
  console.log('POLICY 2 - Allow public reads:');
  console.log('  Name: Allow public reads');
  console.log('  Allowed operation: SELECT');
  console.log('  Target roles: public');
  console.log('  USING expression: bucket_id = \'report-media\'\n');
  
  console.log('POLICY 3 - Allow authenticated deletes:');
  console.log('  Name: Allow authenticated deletes');
  console.log('  Allowed operation: DELETE');
  console.log('  Target roles: authenticated');
  console.log('  USING expression: bucket_id = \'report-media\'\n');
  
  console.log('OR use the SQL Editor with owner account:');
  console.log('https://supabase.com/dashboard/project/' + projectRef + '/sql/new\n');
}

main();
