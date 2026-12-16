# Testing Rate Card Approval Email Notifications

## What's been implemented:

1. **Email Queue System**: When a rate card is submitted for approval, emails are queued in the `email_queue` table
2. **Email Queue Monitor**: A development component that shows pending emails at the bottom of the rate cards page
3. **Process Email API**: An endpoint at `/api/process-email-queue` that processes pending emails
4. **In-App Notifications**: For internal team members, notifications appear in the notification system

## How to test:

1. **Submit a rate card for approval as a vendor**
   - Login as a vendor user
   - Go to the rate cards page
   - Click the submit for approval button on a draft rate card
   - Add approvers with their emails

2. **Check the Email Queue Monitor**
   - On the rate cards page, scroll to the bottom
   - You should see the "Email Queue (Dev Only)" section
   - It will show pending emails with the approval links

3. **Process the email queue**
   - Click the "Process Queue" button in the Email Queue Monitor
   - This simulates sending emails in development
   - The emails will be marked as sent

4. **Access the approval link**
   - In the Email Queue Monitor, click "Open Approval Link"
   - This will open the approval page with the token
   - You can approve or reject the rate card

5. **Check notifications**
   - For internal team members (users who are part of the shipper account)
   - Check the notifications dropdown in the header
   - You should see a notification about the new rate card

## Development vs Production:

- **Development**: Emails are logged to `email_queue` and `email_log` tables. Use the Email Queue Monitor to view and process them.
- **Production**: You would integrate with a real email service (SendGrid, AWS SES, etc.) to actually send the emails.

## Email Templates:

The email data includes:
- Rate card name
- Vendor name
- Shipper name
- Approver name and role
- Direct approval URL with token

## Database Tables:

- `email_queue`: Stores emails to be sent
- `email_log`: Development-only table that logs all emails
- `rate_card_approvals`: Stores approval records with tokens
- `notifications`: Stores in-app notifications

## Debugging:

1. Check Supabase Studio:
   - Look at the `email_queue` table for pending emails
   - Check `email_log` table for all email attempts
   - View `rate_card_approvals` for approval records

2. Check browser console for any JavaScript errors

3. Check the Network tab when submitting for approval

4. The approval URL format is:
   `http://localhost:3000/home/[shipper-slug]/rate-cards/approve?token=[approval-token]`