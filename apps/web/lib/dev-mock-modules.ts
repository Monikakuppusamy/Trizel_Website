/*
* Mock modules for development.

This file is used to mock the modules that are not needed during development (unless they are used).
It allows the development server to load faster by not loading the modules that are not needed.
 */

const noop = (name: string) => {
  return () => {
    console.debug(
      `The function "${name}" is mocked for development because your environment variables indicate that it is not needed. 
    If you think this is a mistake, please open a support ticket.`,
    );
  };
};

// Turnstile
export const Turnstile = undefined;
export const TurnstileProps = {};

// Baselime
export const useBaselimeRum = noop('useBaselimeRum');
export const BaselimeRum = undefined;

// Sentry
export const captureException = noop('Sentry.captureException');
export const captureEvent = noop('Sentry.captureEvent');
export const init = noop('Sentry.init');
export const setUser = noop('Sentry.setUser');

// Stripe
export const loadStripe = noop('Stripe.loadStripe');

// Nodemailer
export const createTransport = () => {
  console.debug(
    `The function "Nodemailer.createTransport" is mocked for development because your environment variables indicate that it is not needed. 
    If you think this is a mistake, please open a support ticket.`,
  );
  
  return {
    sendMail: async (config: any) => {
      console.debug('Mock sendMail called with config:', {
        to: config.to,
        subject: config.subject,
        from: config.from,
      });
      
      // Return a successful response structure like nodemailer would
      return {
        accepted: Array.isArray(config.to) ? config.to : [config.to],
        rejected: [],
        envelopeTime: 1,
        messageTime: 1,
        messageSize: 1000,
        response: '250 2.0.0 OK Mock email sent',
        envelope: {
          from: config.from,
          to: Array.isArray(config.to) ? config.to : [config.to],
        },
        messageId: `<mock-${Date.now()}@localhost>`,
      };
    },
  };
};
