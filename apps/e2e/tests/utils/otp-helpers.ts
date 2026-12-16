import * as OTP from 'totp-generator';

const MFA_SECRET = process.env.MFA_SECRET ?? 'NHOHJVGPO3R3LKVPRMNIYLCDMBHUM2SE';

export function generateTOTP(secret: string = MFA_SECRET): string {
  return OTP.totp(secret, {
    period: 30,
  });
}
