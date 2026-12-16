import React from 'react';

interface ContactAcknowledgmentEmailProps {
  name: string;
  email: string;
  submittedAt?: string;
}

export function ContactAcknowledgmentEmailTemplate({
  name,
  email,
  submittedAt = new Date().toLocaleString(),
}: ContactAcknowledgmentEmailProps) {
  return (
    <html>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>Thank You for Contacting Trizel AI</title>
      </head>
      <body style={{ margin: 0, padding: 0, fontFamily: 'Arial, sans-serif', backgroundColor: '#f8fafc' }}>
        <div style={{ maxWidth: '600px', margin: '0 auto', backgroundColor: '#ffffff' }}>
          {/* Header */}
          <div style={{ 
            backgroundColor: '#f0f9ff', 
            padding: '32px 24px', 
            textAlign: 'center' 
          }}>
            <img 
              src="https://trizel.ai/images/trizel-logo.png" 
              alt="Trizel AI" 
              style={{ 
                height: '40px', 
                marginBottom: '12px' 
              }} 
            />
            <h1 style={{ 
              color: '#218FD7', 
              margin: 0, 
              fontSize: '24px', 
              fontWeight: 'bold' 
            }}>
              Trizel AI
            </h1>
            <p style={{ 
              color: '#64748b', 
              margin: '8px 0 0 0', 
              fontSize: '14px' 
            }}>
              Intelligent Logistics Framework
            </p>
          </div>

          {/* Content */}
          <div style={{ padding: '32px 24px' }}>
            <h2 style={{ 
              color: '#1e293b', 
              margin: '0 0 16px 0', 
              fontSize: '20px', 
              fontWeight: '600' 
            }}>
              Thank You for Reaching Out!
            </h2>
            
            <p style={{ 
              color: '#374151', 
              margin: '0 0 16px 0', 
              fontSize: '16px', 
              lineHeight: '1.6' 
            }}>
              Hi {name},
            </p>
            
            <p style={{ 
              color: '#374151', 
              margin: '0 0 16px 0', 
              fontSize: '16px', 
              lineHeight: '1.6' 
            }}>
              Thank you for contacting Trizel AI! We have received your message and our team is currently reviewing it.
            </p>

            <p style={{ 
              color: '#374151', 
              margin: '0 0 24px 0', 
              fontSize: '16px', 
              lineHeight: '1.6' 
            }}>
              We typically respond to all inquiries within <strong>24 hours</strong> during business days. If your request is urgent, please don&apos;t hesitate to reach out to us directly.
            </p>

            {/* What's Next Section */}
            <div style={{ 
              backgroundColor: '#f0f9ff', 
              border: '1px solid #218FD7', 
              borderRadius: '8px', 
              padding: '20px', 
              marginBottom: '24px' 
            }}>
              <h3 style={{ 
                color: '#218FD7', 
                margin: '0 0 12px 0', 
                fontSize: '16px', 
                fontWeight: '600' 
              }}>
                What&apos;s Next?
              </h3>
              <ul style={{ 
                color: '#1e40af', 
                margin: 0, 
                paddingLeft: '20px', 
                fontSize: '14px', 
                lineHeight: '1.6' 
              }}>
                <li style={{ marginBottom: '8px' }}>Our team will review your message</li>
                <li style={{ marginBottom: '8px' }}>We&apos;ll prepare a personalized response</li>
                <li style={{ marginBottom: '8px' }}>You&apos;ll receive a detailed reply within 24 hours</li>
                <li>If needed, we&apos;ll schedule a call to discuss your requirements</li>
              </ul>
            </div>

            {/* Contact Info */}
            <div style={{ 
              backgroundColor: '#f8fafc', 
              border: '1px solid #e2e8f0', 
              borderRadius: '8px', 
              padding: '20px', 
              marginBottom: '24px' 
            }}>
              <h3 style={{ 
                color: '#1e293b', 
                margin: '0 0 12px 0', 
                fontSize: '16px', 
                fontWeight: '600' 
              }}>
                Need Immediate Assistance?
              </h3>
              <p style={{ 
                color: '#64748b', 
                margin: '0 0 8px 0', 
                fontSize: '14px' 
              }}>
                Email: <a href="mailto:info@trizel.ai" style={{ color: '#1e40af', textDecoration: 'none' }}>info@trizel.ai</a>
              </p>
              <p style={{ 
                color: '#64748b', 
                margin: 0, 
                fontSize: '14px' 
              }}>
                Submitted: {submittedAt}
              </p>
            </div>

            <p style={{ 
              color: '#374151', 
              margin: '0 0 16px 0', 
              fontSize: '16px', 
              lineHeight: '1.6' 
            }}>
              We appreciate your interest in Trizel AI and look forward to helping you optimize your logistics operations.
            </p>

            <p style={{ 
              color: '#374151', 
              margin: 0, 
              fontSize: '16px', 
              lineHeight: '1.6' 
            }}>
              Best regards,<br />
              <strong>The Trizel AI Team</strong>
            </p>
          </div>

          {/* Footer */}
          <div style={{ 
            backgroundColor: '#f8fafc', 
            padding: '24px', 
            textAlign: 'center', 
            borderTop: '1px solid #e2e8f0' 
          }}>
            <p style={{ 
              color: '#64748b', 
              margin: '0 0 8px 0', 
              fontSize: '12px' 
            }}>
              This is an automated acknowledgment email. Please do not reply to this message.
            </p>
            <p style={{ 
              color: '#94a3b8', 
              margin: 0, 
              fontSize: '11px' 
            }}>
              © {new Date().getFullYear()} Trizel AI. All rights reserved.
            </p>
          </div>
        </div>
      </body>
    </html>
  );
}

// Helper function to render the acknowledgment template to HTML string
export function renderContactAcknowledgmentEmail(props: ContactAcknowledgmentEmailProps): string {
  const { name, email, submittedAt = new Date().toLocaleString() } = props;
  
  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Thank You for Contacting Trizel AI</title>
      </head>
      <body style="margin: 0; padding: 0; font-family: Arial, sans-serif; background-color: #f8fafc;">
        <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff;">
          <!-- Header -->
          <div style="background-color: #f0f9ff; padding: 32px 24px; text-align: center;">
            <img
  src="https://trizel.ai/images/trizel-logo.png"
  alt="Trizel AI"
  width="120"
  style="width:120px; height:auto; display:block; margin:0 0 12px 0;"
/>
            <h1 style="color: #218FD7; margin: 0; font-size: 24px; font-weight: bold;">
              Trizel AI
            </h1>
            <p style="color: #64748b; margin: 8px 0 0 0; font-size: 14px;">
              Intelligent Logistics Framework
            </p>
          </div>

          <!-- Content -->
          <div style="padding: 32px 24px;">
            <h2 style="color: #1e293b; margin: 0 0 16px 0; font-size: 20px; font-weight: 600;">
              Thank You for Reaching Out!
            </h2>
            
            <p style="color: #374151; margin: 0 0 16px 0; font-size: 16px; line-height: 1.6;">
              Hi ${name},
            </p>
            
            <p style="color: #374151; margin: 0 0 16px 0; font-size: 16px; line-height: 1.6;">
              Thank you for contacting Trizel AI! We have received your message and our team is currently reviewing it.
            </p>

            <p style="color: #374151; margin: 0 0 24px 0; font-size: 16px; line-height: 1.6;">
              We typically respond to all inquiries within <strong>24 hours</strong> during business days. If your request is urgent, please don&apos;t hesitate to reach out to us directly.
            </p>

            <!-- What's Next Section -->
            <div style="background-color: #f0f9ff; border: 1px solid #218FD7; border-radius: 8px; padding: 20px; margin-bottom: 24px;">
              <h3 style="color: #218FD7; margin: 0 0 12px 0; font-size: 16px; font-weight: 600;">
                What&apos;s Next?
              </h3>
              <ul style="color: #1e40af; margin: 0; padding-left: 20px; font-size: 14px; line-height: 1.6;">
                <li style="margin-bottom: 8px;">Our team will review your message</li>
                <li style="margin-bottom: 8px;">We'll prepare a personalized response</li>
                <li style="margin-bottom: 8px;">You'll receive a detailed reply within 24 hours</li>
                <li>If needed, we'll schedule a call to discuss your requirements</li>
              </ul>
            </div>

            <!-- Contact Info -->
            <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 20px; margin-bottom: 24px;">
              <h3 style="color: #1e293b; margin: 0 0 12px 0; font-size: 16px; font-weight: 600;">
                Need Immediate Assistance?
              </h3>
              <p style="color: #64748b; margin: 0 0 8px 0; font-size: 14px;">
                Email: <a href="mailto:info@trizel.ai" style="color: #1e40af; text-decoration: none;">info@trizel.ai</a>
              </p>
              <p style="color: #64748b; margin: 0; font-size: 14px;">
                Submitted: ${submittedAt}
              </p>
            </div>

            <p style="color: #374151; margin: 0 0 16px 0; font-size: 16px; line-height: 1.6;">
              We appreciate your interest in Trizel AI and look forward to helping you optimize your logistics operations.
            </p>

            <p style="color: #374151; margin: 0; font-size: 16px; line-height: 1.6;">
              Best regards,<br />
              <strong>The Trizel AI Team</strong>
            </p>
          </div>

          <!-- Footer -->
          <div style="background-color: #f8fafc; padding: 24px; text-align: center; border-top: 1px solid #e2e8f0;">
            <p style="color: #64748b; margin: 0 0 8px 0; font-size: 12px;">
              This is an automated acknowledgment email. Please do not reply to this message.
            </p>
            <p style="color: #94a3b8; margin: 0; font-size: 11px;">
              © ${new Date().getFullYear()} Trizel AI. All rights reserved.
            </p>
          </div>
        </div>
      </body>
    </html>
  `;
}
