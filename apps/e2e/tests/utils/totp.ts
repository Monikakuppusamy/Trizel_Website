import * as crypto from 'crypto';

/**
 * Generate a TOTP (Time-based One-Time Password) token
 * @param secret - The base32 encoded secret
 * @param timeStep - Time step in seconds (default: 30)
 * @param digits - Number of digits in the token (default: 6)
 * @returns The TOTP token
 */
export function generateTOTP(
  secret: string,
  timeStep: number = 30,
  digits: number = 6
): string {
  // Convert base32 secret to buffer
  const secretBuffer = base32ToBuffer(secret);
  
  // Get current time counter
  const counter = Math.floor(Date.now() / 1000 / timeStep);
  
  // Create counter buffer (8 bytes, big-endian)
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigInt64BE(BigInt(counter));
  
  // Generate HMAC
  const hmac = crypto.createHmac('sha1', secretBuffer);
  hmac.update(counterBuffer);
  const hmacResult = hmac.digest();
  
  // Dynamic truncation
  const offset = hmacResult[hmacResult.length - 1] & 0x0f;
  const code = (
    ((hmacResult[offset] & 0x7f) << 24) |
    ((hmacResult[offset + 1] & 0xff) << 16) |
    ((hmacResult[offset + 2] & 0xff) << 8) |
    (hmacResult[offset + 3] & 0xff)
  );
  
  // Generate token
  const token = code % Math.pow(10, digits);
  
  // Pad with zeros if necessary
  return token.toString().padStart(digits, '0');
}

/**
 * Convert base32 string to buffer
 * @param base32 - Base32 encoded string
 * @returns Buffer
 */
function base32ToBuffer(base32: string): Buffer {
  // Base32 alphabet (RFC 4648)
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  
  // Remove spaces and convert to uppercase
  const cleanBase32 = base32.replace(/\s/g, '').toUpperCase();
  
  // Validate base32 string
  if (!/^[A-Z2-7]+$/.test(cleanBase32)) {
    throw new Error('Invalid base32 string');
  }
  
  const bits: number[] = [];
  
  // Convert each character to its 5-bit value
  for (const char of cleanBase32) {
    const value = alphabet.indexOf(char);
    if (value === -1) {
      throw new Error(`Invalid base32 character: ${char}`);
    }
    
    // Add 5 bits to the bits array
    for (let i = 4; i >= 0; i--) {
      bits.push((value >> i) & 1);
    }
  }
  
  // Convert bits to bytes
  const bytes: number[] = [];
  for (let i = 0; i < bits.length - 7; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) {
      byte = (byte << 1) | bits[i + j];
    }
    bytes.push(byte);
  }
  
  return Buffer.from(bytes);
}

// Test account TOTP configuration
export const TEST_TOTP_SECRET = 'NHOHJVGPO3R3LKVPRMNIYLCDMBHUM2SE';

/**
 * Generate TOTP for test accounts
 * @returns Current TOTP token
 */
export function generateTestTOTP(): string {
  return generateTOTP(TEST_TOTP_SECRET);
}

/**
 * Wait for a new TOTP token (useful when current token might expire soon)
 * @param secret - The base32 encoded secret
 * @returns Promise that resolves with the new token
 */
export async function waitForNewTOTP(secret: string = TEST_TOTP_SECRET): Promise<string> {
  const currentToken = generateTOTP(secret);
  
  // Wait until we get a different token
  return new Promise((resolve) => {
    const checkInterval = setInterval(() => {
      const newToken = generateTOTP(secret);
      if (newToken !== currentToken) {
        clearInterval(checkInterval);
        resolve(newToken);
      }
    }, 1000);
  });
}