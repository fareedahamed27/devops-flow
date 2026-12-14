import React from 'react';
import { Link } from 'react-router-dom';

// Business details shown on the policy pages. Set them at build time (Netlify > Site settings > Environment):
// VITE_LEGAL_NAME (your name or registered business), VITE_SUPPORT_EMAIL, VITE_SUPPORT_PHONE, VITE_BUSINESS_ADDRESS.
const LEGAL_NAME = import.meta.env.VITE_LEGAL_NAME || 'RelationSync';
const EMAIL = import.meta.env.VITE_SUPPORT_EMAIL || 'support@example.com';
const PHONE = import.meta.env.VITE_SUPPORT_PHONE || '';
const ADDRESS = import.meta.env.VITE_BUSINESS_ADDRESS || 'India';
const UPDATED = '14 December 2026';

const Page: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className="max-w-3xl mx-auto px-4 py-12">
    <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-1">{title}</h1>
    <p className="text-sm text-gray-500 dark:text-gray-400 mb-8">Last updated {UPDATED}</p>
    <div className="space-y-6 text-gray-700 dark:text-gray-300 leading-relaxed [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-gray-900 [&_h2]:dark:text-white [&_h2]:mb-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:space-y-1">
      {children}
    </div>
  </div>
);

const Mail = () => <a className="text-purple-600 dark:text-purple-400 underline" href={`mailto:${EMAIL}`}>{EMAIL}</a>;

export const Terms: React.FC = () => (
  <Page title="Terms of Service">
    <p>These terms are an agreement between you and {LEGAL_NAME} ("we") for using RelationSync. By creating an account you accept them.</p>
    <section><h2>Who can use it</h2><p>You must be 18 or older. Keep your login details private; you're responsible for activity on your account.</p></section>
    <section><h2>What RelationSync is, and isn't</h2>
      <p>RelationSync offers self-reflection check-ins, reports and an AI coach for general wellbeing. It is not therapy, counselling, medical or legal advice, and it is not for emergencies. AI-written text can be wrong; use your own judgement.</p>
      <p>If you or someone else is in danger, call 112. For mental health support in India, call Tele-MANAS on 14416.</p></section>
    <section><h2>Couple features</h2><p>When you pair with a partner, a couple report compares both partners' check-in results. Each partner sees the comparison, not the other's individual answers. Only pair with someone who agrees to it. Either of you can unpair at any time.</p></section>
    <section><h2>Payments</h2>
      <p>Some features, such as the couple report, are paid. Prices are shown in Indian rupees before you pay and include applicable taxes unless stated otherwise. Payments are processed by Razorpay; we never see or store your card or UPI details. A couple report payment unlocks the report for that pair of accounts, including updates after either partner retakes the check-in. Refunds follow our <Link className="text-purple-600 underline" to="/refunds">refund policy</Link>.</p></section>
    <section><h2>Acceptable use</h2><p>Don't misuse the service: no attempts to access other people's accounts, no automated scraping, no harassment through pairing or chat, and no use that breaks the law.</p></section>
    <section><h2>Your content</h2><p>Your answers and messages stay yours. You allow us to process them to provide the service, as described in our <Link className="text-purple-600 underline" to="/privacy">privacy policy</Link>.</p></section>
    <section><h2>Changes and ending</h2><p>We may update the service or these terms and will show the date of the latest version here. You can stop using RelationSync and ask us to delete your account at any time. We may suspend accounts that break these terms.</p></section>
    <section><h2>Liability</h2><p>The service is provided as is. To the extent the law allows, our total liability for any claim is limited to the amount you paid us in the 12 months before it.</p></section>
    <section><h2>Law and contact</h2><p>These terms are governed by the laws of India. Questions: <Mail />.</p></section>
  </Page>
);

export const Privacy: React.FC = () => (
  <Page title="Privacy Policy">
    <p>{LEGAL_NAME} runs RelationSync. This policy explains what we collect, why, and your choices, in line with India's Digital Personal Data Protection Act, 2023.</p>
    <section><h2>What we collect</h2><ul>
      <li>Account details: name, email, password (stored only as a secure hash).</li>
      <li>Profile: age, gender, relationship stage, length and living arrangement, if you give them.</li>
      <li>Check-in answers, reports, and messages you send to the AI coach.</li>
      <li>Pairing: which account you're paired with.</li>
      <li>Payments: order and payment IDs and amounts from Razorpay. We never receive card, UPI or bank details.</li>
      <li>Basic technical logs (IP address, browser) kept for security.</li>
    </ul></section>
    <section><h2>Why we use it</h2><p>To run the check-in, write your reports, power the coach, connect you with your partner, process payments, keep the service secure, and answer your questions. We don't sell your data and don't use it for advertising.</p></section>
    <section><h2>Who we share it with</h2><ul>
      <li>AI providers (Google Gemini, and OpenRouter as a backup) receive your check-in results and coach messages to write responses. We send your first name, not your email.</li>
      <li>Razorpay, to process payments.</li>
      <li>Our hosting provider (Amazon Web Services), which stores the data.</li>
      <li>Your paired partner sees the shared couple report, not your individual answers.</li>
      <li>Authorities, only when the law requires it.</li>
    </ul></section>
    <section><h2>How long we keep it</h2><p>While your account is open. When you delete your account we erase your data within 30 days, except payment records we must keep for tax law.</p></section>
    <section><h2>Your rights</h2><p>You can access, correct or delete your data, withdraw consent, and nominate someone to act for you. Email <Mail /> and we'll reply within 30 days. If you're not satisfied, you can complain to the Data Protection Board of India.</p></section>
    <section><h2>Security</h2><p>Data is encrypted in transit (HTTPS), passwords are hashed, and access is limited to what's needed to run the service.</p></section>
    <section><h2>Contact</h2><p>Grievance and privacy contact: <Mail />.</p></section>
  </Page>
);

export const Refunds: React.FC = () => (
  <Page title="Refund and Cancellation Policy">
    <p>The couple report is a digital product created as soon as you pay, so purchases are generally final. We will refund you in full if:</p>
    <ul>
      <li>you were charged but the report did not unlock or could not be created;</li>
      <li>you were charged more than once for the same couple;</li>
      <li>the report clearly failed to work as described.</li>
    </ul>
    <p>Email <Mail /> within 7 days of paying, with the email on your account and the Razorpay payment ID from your receipt. Approved refunds go back to the original payment method within 5–7 business days.</p>
    <p>There are no subscriptions, so there's nothing to cancel. Nothing is charged again unless you choose to pay.</p>
  </Page>
);

export const Contact: React.FC = () => (
  <Page title="Contact us">
    <p>We're happy to help with your account, payments, refunds or privacy requests.</p>
    <ul>
      <li>Email: <Mail /></li>
      {PHONE && <li>Phone: {PHONE}</li>}
      <li>Business: {LEGAL_NAME}, {ADDRESS}</li>
    </ul>
    <p>We usually reply within 2 business days.</p>
  </Page>
);
