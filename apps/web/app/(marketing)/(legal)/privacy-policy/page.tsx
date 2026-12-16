import { LegalDocument } from '~/(marketing)/(legal)/_components/legal-document';
import { SitePageHeader } from '~/(marketing)/_components/site-page-header';
import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';

export async function generateMetadata() {
  const { t } = await createI18nServerInstance();

  return {
    title: t('marketing:privacyPolicy'),
  };
}

async function PrivacyPolicyPage() {
  const { t } = await createI18nServerInstance();

  return (
    <div>
      <SitePageHeader
        eyebrow={t('marketing:landing.pages.legalEyebrow')}
        title={t('marketing:privacyPolicy')}
        subtitle={t('marketing:privacyPolicyDescription')}
      />

      <LegalDocument updated={'Last updated: 12 March 2026'}>
        <h2 id="introduction">1. Introduction</h2>
        <p>
          Malvin SCM Pty Ltd (ABN pending) (&quot;we&quot;, &quot;us&quot;,
          &quot;our&quot;) operates the Trizel platform at trizel.ai. We are
          committed to protecting your personal information in accordance with
          the Australian Privacy Act 1988 (Cth) and the Australian Privacy
          Principles (APPs).
        </p>
        <p>
          This Privacy Policy explains how we collect, use, disclose, and store
          personal information when you use our logistics intelligence platform.
        </p>

        <h2 id="information-we-collect">2. Information We Collect</h2>
        <h3>2.1 Account Information</h3>
        <p>
          When you create an account we collect your name, email address,
          company name, and role. For Logistics Service Provider (LSP) accounts
          we also collect business registration details, service capabilities,
          and banking information for invoicing purposes.
        </p>
        <h3>2.2 Usage Data</h3>
        <p>
          We automatically collect information about how you interact with the
          platform, including pages visited, features used, browser type, IP
          address, and device information.
        </p>
        <h3>2.3 Logistics Data</h3>
        <p>
          You may upload or enter shipment data, rate cards, invoices, and other
          freight-related information. This data is processed to provide our
          core services.
        </p>

        <h2 id="how-we-use">3. How We Use Your Information</h2>
        <p>We use your information to:</p>
        <ul>
          <li>Provide, maintain, and improve the Trizel platform</li>
          <li>Process rate card submissions and approval workflows</li>
          <li>Facilitate invoice processing and validation</li>
          <li>Enable rate comparison and freight analytics</li>
          <li>
            Send notifications about approvals, assignments, and system updates
          </li>
          <li>Respond to support requests and communicate with you</li>
          <li>Comply with legal obligations</li>
        </ul>

        <h2 id="how-we-share">4. How We Share Your Information</h2>
        <p>
          We do not sell your personal information. We may share information in
          the following circumstances:
        </p>
        <ul>
          <li>
            <strong>Between platform participants:</strong> Rate cards and
            shipment data are shared between shippers and their assigned LSPs as
            part of normal platform operations.
          </li>
          <li>
            <strong>Service providers:</strong> We use third-party services for
            hosting (Supabase, Vercel), email delivery (Resend), and analytics.
            These providers only access data necessary to perform their
            services.
          </li>
          <li>
            <strong>Legal requirements:</strong> We may disclose information if
            required by law, regulation, or legal process.
          </li>
        </ul>

        <h2 id="storage-and-security">5. Data Storage and Security</h2>
        <p>
          Your data is stored on servers located in the Sydney, Australia
          region. We implement industry-standard security measures including
          encryption in transit (TLS), row-level security policies, and
          role-based access controls. Banking details are stored in encrypted
          format.
        </p>

        <h2 id="retention">6. Data Retention</h2>
        <p>
          We retain your account data for as long as your account is active.
          Logistics data (shipments, invoices, rate cards) is retained in
          accordance with Australian tax and commercial record keeping
          requirements (generally 7 years). You may request deletion of your
          account and personal data at any time, subject to legal retention
          obligations.
        </p>

        <h2 id="cookies">7. Cookies</h2>
        <p>
          We use essential cookies for authentication, session management, and
          user preferences (such as sidebar state and language selection). We
          may also use analytics cookies with your consent. See our Cookie
          Policy for details.
        </p>

        <h2 id="your-rights">8. Your Rights</h2>
        <p>Under the Australian Privacy Principles, you have the right to:</p>
        <ul>
          <li>Access the personal information we hold about you</li>
          <li>Request correction of inaccurate information</li>
          <li>Request deletion of your personal information</li>
          <li>Withdraw consent for optional data processing</li>
          <li>
            Lodge a complaint with the Office of the Australian Information
            Commissioner (OAIC)
          </li>
        </ul>

        <h2 id="international-transfers">9. International Data Transfers</h2>
        <p>
          While our primary data storage is in Australia, some third-party
          services may process data in other jurisdictions. We ensure
          appropriate safeguards are in place for any international transfers in
          accordance with APP 8.
        </p>

        <h2 id="changes">10. Changes to This Policy</h2>
        <p>
          We may update this Privacy Policy from time to time. We will notify
          you of material changes via email or through the platform. Continued
          use of the platform after changes constitutes acceptance of the
          updated policy.
        </p>

        <h2 id="contact">11. Contact Us</h2>
        <p>
          If you have questions about this Privacy Policy or wish to exercise
          your rights, please contact us at:
        </p>
        <p>
          Malvin SCM Pty Ltd
          <br />
          Email: privacy@malvinscm.com
          <br />
          Website: www.malvinscm.com
        </p>
      </LegalDocument>
    </div>
  );
}

export default withI18n(PrivacyPolicyPage);
