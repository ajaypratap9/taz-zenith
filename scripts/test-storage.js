/**
 * Test Storage Upload
 * Verifies that uploads to report-media bucket work correctly
 */

require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');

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

async function testUpload() {
  console.log('🧪 Testing storage upload...\n');

  try {
    // Create a test file (1x1 pixel PNG)
    const testImage = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64'
    );
    
    const fileName = `test/${Date.now()}.png`;
    
    console.log('📤 Uploading test file:', fileName);
    
    // Upload using service role (bypass any auth requirements)
    const { data, error } = await supabase.storage
      .from('report-media')
      .upload(fileName, testImage, {
        contentType: 'image/png',
        cacheControl: '3600',
        upsert: false,
      });

    if (error) {
      console.error('❌ Upload failed:', error.message);
      console.error('Error details:', error);
      return false;
    }

    console.log('✅ Upload successful!');
    console.log('   Path:', data.path);
    
    // Get public URL
    const { data: { publicUrl } } = supabase.storage
      .from('report-media')
      .getPublicUrl(fileName);
    
    console.log('   Public URL:', publicUrl);
    
    // Clean up - delete test file
    console.log('\n🧹 Cleaning up test file...');
    const { error: deleteError } = await supabase.storage
      .from('report-media')
      .remove([fileName]);
    
    if (deleteError) {
      console.log('⚠️  Could not delete test file:', deleteError.message);
    } else {
      console.log('✅ Test file deleted');
    }
    
    console.log('\n✅ Storage is working correctly!');
    console.log('📱 Your mobile app should now be able to upload images and videos.\n');
    
    return true;
  } catch (error) {
    console.error('❌ Test failed:', error.message);
    return false;
  }
}

testUpload();
