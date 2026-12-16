
const fetch = require('node-fetch');

const SUPABASE_FUNCTION_URL = 'http://localhost:54321/functions/v1/process-incoming-emails';
const SUPABASE_SERVICE_ROLE_KEY = process.env.NEXT_SUPABASE_SERVICE_ROLE_KEY; // Ensure this is set in your local .env

if (!SUPABASE_SERVICE_ROLE_KEY) {
  console.error('SUPABASE_SERVICE_ROLE_KEY is not set. Please add it to your .env file.');
  process.exit(1);
}

const triggerFunction = async () => {
  console.log(`[${new Date().toISOString()}] Triggering process-incoming-emails function...`);
  try {
    const response = await fetch(SUPABASE_FUNCTION_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      },
      // You can send a body if your function expects one, otherwise an empty object is fine
      body: JSON.stringify({}),
    });

    if (response.ok) {
      const data = await response.json();
      console.log(`[${new Date().toISOString()}] Function triggered successfully:`, data);
    } else {
      const errorText = await response.text();
      console.error(`[${new Date().toISOString()}] Failed to trigger function: ${response.status} ${response.statusText} - ${errorText}`);
    }
  } catch (error) {
    console.error(`[${new Date().toISOString()}] Error triggering function:`, error);
  }
};

// Trigger immediately and then every 5 minutes (300000 milliseconds)
triggerFunction();
setInterval(triggerFunction, 300000);

console.log('Email processing cron job simulator started. Will trigger every 5 minutes.');
