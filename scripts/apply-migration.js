/**
 * Apply Migration Script
 * Run database migrations to Supabase
 */

const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

async function applyMigration(migrationFile) {
  try {
    console.log(`\n📁 Reading migration: ${migrationFile}`);
    
    const migrationPath = path.join(__dirname, '../infra/supabase/migrations', migrationFile);
    const sql = fs.readFileSync(migrationPath, 'utf8');
    
    console.log('🚀 Applying migration...');
    
    // Split SQL into individual statements
    const statements = sql
      .split(';')
      .map(s => s.trim())
      .filter(s => s && !s.startsWith('--'));
    
    for (const statement of statements) {
      if (!statement) continue;
      
      const { error } = await supabase.rpc('exec_sql', {
        sql_query: statement + ';'
      });
      
      if (error) {
        // Try direct SQL execution if RPC doesn't work
        console.log('⚠️  RPC method failed, trying direct SQL...');
        const response = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/exec_sql`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'apikey': process.env.SUPABASE_SERVICE_ROLE_KEY,
            'Authorization': `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`
          },
          body: JSON.stringify({ sql_query: statement + ';' })
        });
        
        if (!response.ok) {
          throw new Error(`SQL execution failed: ${await response.text()}`);
        }
      }
    }
    
    console.log('✅ Migration applied successfully!');
    
  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    console.error('\n📋 Please apply the migration manually:');
    console.error('1. Go to Supabase Dashboard > SQL Editor');
    console.error(`2. Paste the contents of: ${migrationFile}`);
    console.error('3. Run the query\n');
    process.exit(1);
  }
}

// Main execution
const migrationFile = process.argv[2] || '002_fix_user_creation.sql';

console.log('🔧 Taj Zenith - Database Migration Tool');
console.log('========================================');

applyMigration(migrationFile);
