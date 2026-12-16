import { FullConfig } from '@playwright/test';

async function globalSetup(config: FullConfig) {
  console.log('🚀 Starting E2E test setup...');
  
  // Set environment variables for tests
  process.env.NODE_ENV = 'test';
  process.env.MAILPIT_URL = process.env.MAILPIT_URL || 'http://localhost:54324';
  process.env.TOTP_SECRET = 'NHOHJVGPO3R3LKVPRMNIYLCDMBHUM2SE';
  
  // Create screenshots directory
  const fs = require('fs');
  const path = require('path');
  const screenshotsDir = path.join(__dirname, '../../screenshots');
  if (!fs.existsSync(screenshotsDir)) {
    fs.mkdirSync(screenshotsDir, { recursive: true });
  }
  
  // Wait for services to be ready
  console.log('⏳ Waiting for services to be ready...');
  
  // Check if services are already running
  const webAppRunning = await isServiceRunning('http://localhost:3000');
  const supabaseRunning = await isServiceRunning('http://localhost:54321');
  const mailpitRunning = await isServiceRunning('http://localhost:54324');
  
  if (!webAppRunning) {
    console.log('⚠️  Web application not running. Please start it with: pnpm dev');
    console.log('   Or set PLAYWRIGHT_SERVER_COMMAND="pnpm dev" to auto-start');
  }
  
  if (!supabaseRunning) {
    console.log('⚠️  Supabase not running. Please start it with: pnpm supabase:web:start');
  }
  
  if (!mailpitRunning) {
    console.log('⚠️  Mailpit not running at http://localhost:54324');
    console.log('   Email tests may fail. Start with: docker run -p 8025:8025 -p 54324:54324 axllent/mailpit');
  }
  
  // Only fail if critical services are not running
  if (!webAppRunning || !supabaseRunning) {
    throw new Error('Required services are not running. Please start them before running tests.');
  }
  
  console.log('✅ E2E test setup complete!');
  
  return async () => {
    // Cleanup function
  };
}

async function isServiceRunning(url: string): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    
    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timeoutId);
    return response.status < 500;
  } catch (error) {
    return false;
  }
}

async function waitForService(url: string, serviceName: string, maxRetries = 30) {
  for (let i = 0; i < maxRetries; i++) {
    try {
      const response = await fetch(url);
      if (response.ok || response.status < 500) {
        console.log(`✅ ${serviceName} is ready at ${url}`);
        return;
      }
    } catch (error) {
      // Service not ready yet
    }
    
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  
  throw new Error(`${serviceName} failed to start at ${url}`);
}

export default globalSetup;