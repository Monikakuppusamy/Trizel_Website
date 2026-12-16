/**
 * Generates a random template code in the format: TPL-XXXXX-YYYY
 * where XXXXX is a random alphanumeric string and YYYY is the current year
 */
export function generateTemplateCode(): string {
  const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let randomPart = '';
  
  for (let i = 0; i < 5; i++) {
    randomPart += characters.charAt(Math.floor(Math.random() * characters.length));
  }
  
  const year = new Date().getFullYear();
  
  return `TPL-${randomPart}-${year}`;
}