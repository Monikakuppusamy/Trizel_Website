import { Page } from '@playwright/test';

export class MailpitHelper {
  private mailpitUrl: string;
  private page: Page;

  constructor(page: Page, mailpitUrl: string = 'http://localhost:54324') {
    this.page = page;
    this.mailpitUrl = mailpitUrl;
  }

  /**
   * Get the latest email for a recipient
   * @param recipient - Email address of the recipient
   * @param subject - Optional subject filter
   * @returns Email details
   */
  async getLatestEmail(recipient: string, subject?: string): Promise<{
    subject: string;
    body: string;
    from: string;
    to: string;
    html: string;
  } | null> {
    // Navigate to Mailpit in a new context to avoid interfering with main test
    const context = await this.page.context().browser()?.newContext();
    if (!context) throw new Error('Could not create browser context');
    
    const mailpitPage = await context.newPage();
    
    try {
      await mailpitPage.goto(this.mailpitUrl);
      await mailpitPage.waitForLoadState('networkidle');

      // Search for emails to recipient
      const searchInput = mailpitPage.locator('input[placeholder*="Search"]');
      if (await searchInput.isVisible()) {
        await searchInput.fill(`to:${recipient}`);
        await searchInput.press('Enter');
        await mailpitPage.waitForTimeout(1000);
      }

      // Get list of emails
      const emails = mailpitPage.locator('.message-list-item');
      const emailCount = await emails.count();

      if (emailCount === 0) {
        return null;
      }

      // Click on the latest email (first in list)
      let targetEmail = emails.first();
      
      // If subject filter provided, find matching email
      if (subject) {
        for (let i = 0; i < emailCount; i++) {
          const email = emails.nth(i);
          const emailSubject = await email.locator('.subject').textContent();
          if (emailSubject?.includes(subject)) {
            targetEmail = email;
            break;
          }
        }
      }

      await targetEmail.click();
      await mailpitPage.waitForTimeout(500);

      // Extract email details
      const emailSubject = await mailpitPage.locator('.message-header .subject').textContent() || '';
      const emailFrom = await mailpitPage.locator('.message-header .from').textContent() || '';
      const emailTo = await mailpitPage.locator('.message-header .to').textContent() || '';
      
      // Get email body (try iframe first, then fallback)
      let emailBody = '';
      let emailHtml = '';
      
      const iframe = mailpitPage.frameLocator('iframe.message-html-body');
      if (await iframe.locator('body').isVisible().catch(() => false)) {
        emailHtml = await iframe.locator('body').innerHTML();
        emailBody = await iframe.locator('body').textContent() || '';
      } else {
        // Fallback to text content
        const textContent = mailpitPage.locator('.message-text-body');
        if (await textContent.isVisible()) {
          emailBody = await textContent.textContent() || '';
        }
      }

      return {
        subject: emailSubject.trim(),
        from: emailFrom.trim(),
        to: emailTo.trim(),
        body: emailBody.trim(),
        html: emailHtml,
      };
    } finally {
      await mailpitPage.close();
      await context.close();
    }
  }

  /**
   * Extract link from email body
   * @param emailBody - Email body content
   * @param linkText - Text to search for near the link
   * @returns URL or null
   */
  extractLink(emailBody: string, linkText: string): string | null {
    // Try to find link with specific text
    const linkRegex = new RegExp(`href="([^"]+)"[^>]*>\\s*${linkText}`, 'i');
    const match = emailBody.match(linkRegex);
    
    if (match) {
      return match[1];
    }

    // Fallback: find any link containing the text
    const allLinksRegex = /href="([^"]+)"/g;
    let linkMatch;
    while ((linkMatch = allLinksRegex.exec(emailBody)) !== null) {
      if (emailBody.includes(linkText) && 
          emailBody.indexOf(linkText) - emailBody.indexOf(linkMatch[0]) < 100) {
        return linkMatch[1];
      }
    }

    return null;
  }

  /**
   * Wait for email to arrive
   * @param recipient - Email address of the recipient
   * @param subject - Optional subject filter
   * @param timeout - Maximum time to wait in milliseconds
   * @returns Email details
   */
  async waitForEmail(
    recipient: string,
    subject?: string,
    timeout: number = 30000
  ): Promise<{
    subject: string;
    body: string;
    from: string;
    to: string;
    html: string;
  }> {
    const startTime = Date.now();
    
    while (Date.now() - startTime < timeout) {
      const email = await this.getLatestEmail(recipient, subject);
      
      if (email) {
        return email;
      }
      
      await this.page.waitForTimeout(2000);
    }
    
    throw new Error(`Email not received within ${timeout}ms for ${recipient}`);
  }

  /**
   * Clear all emails (useful for test cleanup)
   */
  async clearAllEmails(): Promise<void> {
    const context = await this.page.context().browser()?.newContext();
    if (!context) throw new Error('Could not create browser context');
    
    const mailpitPage = await context.newPage();
    
    try {
      await mailpitPage.goto(this.mailpitUrl);
      await mailpitPage.waitForLoadState('networkidle');

      // Click delete all button if available
      const deleteAllButton = mailpitPage.locator('button:has-text("Delete all")');
      if (await deleteAllButton.isVisible()) {
        await deleteAllButton.click();
        
        // Confirm deletion if needed
        const confirmButton = mailpitPage.locator('button:has-text("Confirm")');
        if (await confirmButton.isVisible()) {
          await confirmButton.click();
        }
      }
    } finally {
      await mailpitPage.close();
      await context.close();
    }
  }

  /**
   * Get invitation link from email
   * @param recipient - Email address
   * @returns Invitation URL
   */
  async getInvitationLink(recipient: string): Promise<string> {
    const email = await this.waitForEmail(recipient);
    
    const inviteLink = this.extractLink(email.html || email.body, 'Accept') ||
                      this.extractLink(email.html || email.body, 'Join') ||
                      this.extractLink(email.html || email.body, 'Get Started');
    
    if (!inviteLink) {
      throw new Error('Could not find invitation link in email');
    }
    
    return inviteLink;
  }

  /**
   * Get verification code from email
   * @param recipient - Email address
   * @returns Verification code
   */
  async getVerificationCode(recipient: string): Promise<string> {
    const email = await this.waitForEmail(recipient);
    
    // Look for 6-digit code
    const codeMatch = email.body.match(/\b\d{6}\b/);
    
    if (!codeMatch) {
      throw new Error('Could not find verification code in email');
    }
    
    return codeMatch[0];
  }
}