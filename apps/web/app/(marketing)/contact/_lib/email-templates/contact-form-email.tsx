import React from 'react';

interface ContactFormEmailProps {
  name: string;
  email: string;
  message: string;
  submittedAt?: string;
}

export function ContactFormEmailTemplate({
  name,
  email,
  message,
  submittedAt = new Date().toLocaleString(),
}: ContactFormEmailProps) {
  return (
    <html>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>New Contact Form Submission</title>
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
              New Contact Form Submission
            </h2>
            
            <p style={{ 
              color: '#64748b', 
              margin: '0 0 24px 0', 
              fontSize: '14px', 
              lineHeight: '1.5' 
            }}>
              You have received a new contact form submission from your website.
            </p>

            {/* Contact Details Card */}
            <div style={{ 
              backgroundColor: '#f8fafc', 
              border: '1px solid #e2e8f0', 
              borderRadius: '8px', 
              padding: '24px', 
              marginBottom: '24px' 
            }}>
              <h3 style={{ 
                color: '#1e293b', 
                margin: '0 0 16px 0', 
                fontSize: '16px', 
                fontWeight: '600' 
              }}>
                Contact Details
              </h3>
              
              <div style={{ marginBottom: '12px' }}>
                <span style={{ 
                  color: '#64748b', 
                  fontSize: '14px', 
                  fontWeight: '500',
                  display: 'inline-block',
                  width: '80px'
                }}>
                  Name:
                </span>
                <span style={{ 
                  color: '#1e293b', 
                  fontSize: '14px', 
                  fontWeight: '500' 
                }}>
                  {name}
                </span>
              </div>
              
              <div style={{ marginBottom: '12px' }}>
                <span style={{ 
                  color: '#64748b', 
                  fontSize: '14px', 
                  fontWeight: '500',
                  display: 'inline-block',
                  width: '80px'
                }}>
                  Email:
                </span>
                <a href={`mailto:${email}`} style={{ 
                  color: '#1e40af', 
                  fontSize: '14px', 
                  textDecoration: 'none' 
                }}>
                  {email}
                </a>
              </div>
              
              <div>
                <span style={{ 
                  color: '#64748b', 
                  fontSize: '14px', 
                  fontWeight: '500',
                  display: 'inline-block',
                  width: '80px'
                }}>
                  Submitted:
                </span>
                <span style={{ 
                  color: '#64748b', 
                  fontSize: '14px' 
                }}>
                  {submittedAt}
                </span>
              </div>
            </div>

            {/* Message */}
            <div>
              <h3 style={{ 
                color: '#1e293b', 
                margin: '0 0 12px 0', 
                fontSize: '16px', 
                fontWeight: '600' 
              }}>
                Message
              </h3>
              <div style={{ 
                backgroundColor: '#ffffff', 
                border: '1px solid #e2e8f0', 
                borderRadius: '6px', 
                padding: '16px',
                fontSize: '14px',
                lineHeight: '1.6',
                color: '#374151',
                whiteSpace: 'pre-wrap'
              }}>
                {message}
              </div>
            </div>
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
              This email was sent from your Trizel AI contact form.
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

// Helper function to render the template to HTML string
export function renderContactFormEmail(props: ContactFormEmailProps): string {
  // In a real implementation, you might want to use a proper HTML renderer
  // For now, we'll create a simple HTML string
  const { name, email, message, submittedAt = new Date().toLocaleString() } = props;
  
  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>New Contact Form Submission</title>
      </head>
      <body style="margin: 0; padding: 0; font-family: Arial, sans-serif; background-color: #f8fafc;">
        <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff;">
          <!-- Header -->
          <div style="background-color: #f0f9ff; padding: 32px 24px; text-align: center;">
            <img src="https://trizel.ai/images/trizel-logo.png" alt="Trizel AI" style="height: 40px; margin-bottom: 12px;" />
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
              New Contact Form Submission
            </h2>
            
            <p style="color: #64748b; margin: 0 0 24px 0; font-size: 14px; line-height: 1.5;">
              You have received a new contact form submission from your website.
            </p>

            <!-- Contact Details Card -->
            <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 24px; margin-bottom: 24px;">
              <h3 style="color: #1e293b; margin: 0 0 16px 0; font-size: 16px; font-weight: 600;">
                Contact Details
              </h3>
              
              <div style="margin-bottom: 12px;">
                <span style="color: #64748b; font-size: 14px; font-weight: 500; display: inline-block; width: 80px;">
                  Name:
                </span>
                <span style="color: #1e293b; font-size: 14px; font-weight: 500;">
                  ${name}
                </span>
              </div>
              
              <div style="margin-bottom: 12px;">
                <span style="color: #64748b; font-size: 14px; font-weight: 500; display: inline-block; width: 80px;">
                  Email:
                </span>
                <a href="mailto:${email}" style="color: #1e40af; font-size: 14px; text-decoration: none;">
                  ${email}
                </a>
              </div>
              
              <div>
                <span style="color: #64748b; font-size: 14px; font-weight: 500; display: inline-block; width: 80px;">
                  Submitted:
                </span>
                <span style="color: #64748b; font-size: 14px;">
                  ${submittedAt}
                </span>
              </div>
            </div>

            <!-- Message -->
            <div>
              <h3 style="color: #1e293b; margin: 0 0 12px 0; font-size: 16px; font-weight: 600;">
                Message
              </h3>
              <div style="background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 6px; padding: 16px; font-size: 14px; line-height: 1.6; color: #374151; white-space: pre-wrap;">
                ${message}
              </div>
            </div>
          </div>

          <!-- Footer -->
          <div style="background-color: #f8fafc; padding: 24px; text-align: center; border-top: 1px solid #e2e8f0;">
            <p style="color: #64748b; margin: 0 0 8px 0; font-size: 12px;">
              This email was sent from your Trizel AI contact form.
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
