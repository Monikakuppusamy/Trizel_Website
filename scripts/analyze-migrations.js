#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

const migrationsDir = path.join(__dirname, '../apps/web/supabase/migrations');

// Read all migration files
const files = fs.readdirSync(migrationsDir)
  .filter(f => f.endsWith('.sql') && !f.includes('.skip'))
  .sort();

// Group migrations by date
const migrationsByDate = {};
const migrationsByFeature = {};

files.forEach(file => {
  const content = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');
  const date = file.substring(0, 8); // YYYYMMDD
  const name = file.substring(9).replace('.sql', '');
  
  // Extract key features from content
  const features = [];
  if (content.includes('notification')) features.push('notifications');
  if (content.includes('rate_card')) features.push('rate_cards');
  if (content.includes('vendor')) features.push('vendor');
  if (content.includes('lsp')) features.push('lsp');
  if (content.includes('approval')) features.push('approval');
  if (content.includes('invoice')) features.push('invoice');
  if (content.includes('permission')) features.push('permissions');
  if (content.includes('function')) features.push('functions');
  
  // Group by date
  if (!migrationsByDate[date]) {
    migrationsByDate[date] = [];
  }
  migrationsByDate[date].push({
    file,
    name,
    features,
    size: content.length,
    lineCount: content.split('\n').length
  });
  
  // Group by feature
  features.forEach(feature => {
    if (!migrationsByFeature[feature]) {
      migrationsByFeature[feature] = [];
    }
    migrationsByFeature[feature].push({
      file,
      date,
      name,
      size: content.length
    });
  });
});

console.log('Migration Analysis Report');
console.log('========================\n');

console.log('Total migrations:', files.length);
console.log('\nMigrations by Date:');
console.log('-------------------');

Object.entries(migrationsByDate).forEach(([date, migrations]) => {
  if (migrations.length > 3) {
    console.log(`\n${date} (${migrations.length} migrations) - CANDIDATE FOR CONSOLIDATION`);
    migrations.forEach(m => {
      console.log(`  - ${m.name} (${m.lineCount} lines, features: ${m.features.join(', ')})`);
    });
  }
});

console.log('\n\nMigrations by Feature:');
console.log('----------------------');

Object.entries(migrationsByFeature).forEach(([feature, migrations]) => {
  console.log(`\n${feature.toUpperCase()} (${migrations.length} migrations)`);
  if (migrations.length > 5) {
    console.log('  HIGH CONSOLIDATION POTENTIAL');
  }
  
  // Group by date within feature
  const byDate = {};
  migrations.forEach(m => {
    if (!byDate[m.date]) byDate[m.date] = [];
    byDate[m.date].push(m);
  });
  
  Object.entries(byDate).forEach(([date, migs]) => {
    if (migs.length > 1) {
      console.log(`  ${date}: ${migs.length} migrations`);
      migs.forEach(m => {
        console.log(`    - ${m.name}`);
      });
    }
  });
});

// Find duplicate or similar migrations
console.log('\n\nPotential Duplicate Migrations:');
console.log('-------------------------------');

const namePatterns = {};
files.forEach(file => {
  const name = file.substring(9).replace('.sql', '');
  const basePattern = name.replace(/_fix_|_add_|_update_|_create_/, '_X_').replace(/\d+/g, 'N');
  
  if (!namePatterns[basePattern]) {
    namePatterns[basePattern] = [];
  }
  namePatterns[basePattern].push(file);
});

Object.entries(namePatterns).forEach(([pattern, files]) => {
  if (files.length > 1) {
    console.log(`\nPattern: ${pattern}`);
    files.forEach(f => console.log(`  - ${f}`));
  }
});

// Summary recommendations
console.log('\n\nConsolidation Recommendations:');
console.log('-----------------------------');

const recommendations = [
  {
    date: '20250715',
    count: migrationsByDate['20250715']?.length || 0,
    name: 'Rate Card Submission & Versioning Fixes',
    files: migrationsByDate['20250715']?.map(m => m.file) || []
  },
  {
    date: '20250711',
    count: migrationsByDate['20250711']?.length || 0,
    name: 'Notification System & Approval Process',
    files: migrationsByDate['20250711']?.map(m => m.file) || []
  },
  {
    date: '20250714',
    count: migrationsByDate['20250714']?.length || 0,
    name: 'LSP Account Management',
    files: migrationsByDate['20250714']?.map(m => m.file) || []
  },
  {
    date: '20250629',
    count: migrationsByDate['20250629']?.length || 0,
    name: 'Invoice Approval System',
    files: migrationsByDate['20250629']?.map(m => m.file) || []
  }
];

recommendations
  .filter(r => r.count > 3)
  .forEach(rec => {
    console.log(`\n${rec.name} (${rec.count} files):`);
    console.log(`  Consolidate into: ${rec.date}_consolidated_${rec.name.toLowerCase().replace(/ /g, '_')}.sql`);
    console.log('  Files to combine:');
    rec.files.forEach(f => console.log(`    - ${f}`));
  });

console.log('\n\nEstimated reduction: From', files.length, 'files to approximately', 
  files.length - recommendations.reduce((sum, r) => sum + Math.max(0, r.count - 1), 0), 'files');