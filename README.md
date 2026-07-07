# supabase-africas-talking-sms

A Supabase Edge Function that integrates [Africa's Talking](https://africastalking.com) as an SMS provider for Supabase Auth phone OTP verification — using the **Send SMS Hook**.

Built specifically for developers targeting East and West African markets where Africa's Talking is the most reliable, cost-effective, and widely supported SMS provider. Supports Kenya, Nigeria, Uganda, Tanzania, Ethiopia, Ghana, Rwanda, Zambia, and more.

---

## What does this Edge Function do?

This function acts as a **Send SMS Hook** for Supabase Auth. When a user signs in with their phone number or requests an OTP, Supabase Auth calls this Edge Function instead of using a built-in SMS provider. The function receives the phone number and OTP, then forwards the SMS via the Africa's Talking API.

It handles:
- Webhook signature verification (ensures requests come only from your Supabase project)
- Sending OTP SMS via Africa's Talking's REST API
- Sandbox and production environment switching
- Proper error reporting back to Supabase Auth

---

## When would I want to use this?

- You are building an app for users in **Africa** (Kenya, Nigeria, Uganda, Tanzania, Ghana, Rwanda, Zambia, Ethiopia, etc.)
- You want **lower SMS costs** compared to Twilio or MessageBird for African phone numbers
- You already have an Africa's Talking account or prefer to consolidate your African communications stack
- You want phone OTP auth that actually works reliably with `+254`, `+234`, `+256`, `+255` numbers

---

## Setup

### Prerequisites

- [Supabase CLI](https://supabase.com/docs/guides/cli) installed
- An [Africa's Talking account](https://account.africastalking.com) with an app created
- A Supabase project (local or cloud)

---

### Step 1 — Get your Africa's Talking credentials

1. Log in to [account.africastalking.com](https://account.africastalking.com)
2. Create a new app (or use an existing one)
3. Navigate to **Settings → API Key** to generate your API key
4. Note your **app username** (this is NOT your email — it's the username you set when creating the app)
5. For local development, use `sandbox` as your username and get the sandbox API key from the **Sandbox** app dashboard

> **Note:** The sandbox and production environments use different API keys and different endpoints. Always test with `sandbox` first.

---

### Step 2 — Generate your Hook Secret

Run this in your terminal to generate a secure base64 secret:

```bash
openssl rand -base64 32
```

Then format it as:

```
v1,whsec_<your_base64_output>
```

Example:
```
v1,whsec_dGhpcyBpcyBhbiBleGFtcGxlIHNlY3JldA==
```

---

### Step 3 — Configure environment variables

Copy `.env.local` and fill in your values:

```bash
# Africa's Talking credentials
AT_API_KEY="your_api_key_here"
AT_USERNAME="sandbox"           # use "sandbox" for local dev
AT_SENDER_ID=""                 # optional: your registered shortcode

# Supabase Hook Secret
SEND_SMS_HOOK_SECRET="v1,whsec_your_base64_secret_here"
```

---

### Step 4 — Deploy the Edge Function

```bash
# Link your project (skip if already linked)
supabase link --project-ref your_project_ref

# Deploy the function
supabase functions deploy send-sms --no-verify-jwt

# Set environment variables on your project
supabase secrets set AT_API_KEY="your_api_key_here"
supabase secrets set AT_USERNAME="your_at_username"
supabase secrets set AT_SENDER_ID=""               # optional
supabase secrets set SEND_SMS_HOOK_SECRET="v1,whsec_your_secret"
```

---

### Step 5 — Enable the Send SMS Hook in Supabase

#### Via the Dashboard:
1. Go to **Authentication → Hooks** in your Supabase project dashboard
2. Find **Send SMS**
3. Enable it and set the URI to your deployed function URL:
   ```
   https://<project-ref>.supabase.co/functions/v1/send-sms
   ```
4. Set the secret to your `SEND_SMS_HOOK_SECRET` value

#### Via `config.toml` (local development):
```toml
[auth.hook.send_sms]
enabled = true
uri = "http://host.docker.internal:54321/functions/v1/send-sms"
secret = "env(SEND_SMS_HOOK_SECRET)"
```

---

## Testing

### Test with cURL

Use the [JSON Schema Faker Tool](https://json-schema-faker.js.org/) to generate a sample payload, or use this example directly:

```bash
curl -i --location --request POST \
  'http://localhost:54321/functions/v1/send-sms' \
  --header 'Content-Type: application/json' \
  --data '{
    "user": {
      "id": "d4e5f6a7-b8c9-4d0e-a1b2-c3d4e5f6a7b8",
      "phone": "+254712345678"
    },
    "sms": {
      "otp": "123456",
      "token_hash": "abc123def456",
      "token": "123456"
    }
  }'
```

Expected response on success:
```json
{}
```
HTTP Status: `200 OK`

---

### Test with the Supabase JS client

```javascript
const { data, error } = await supabase.auth.signInWithOtp({
  phone: '+254712345678',
})

console.log(data, error)
```

Check your Africa's Talking dashboard or sandbox simulator to confirm the message was delivered.

---

## Supported Countries & Number Formats

Africa's Talking supports phone numbers in E.164 format. Supabase Auth sends numbers in this format by default. Examples:

| Country  | Format        | Example          |
|----------|---------------|------------------|
| Kenya    | +254XXXXXXXXX | +254712345678    |
| Nigeria  | +234XXXXXXXXXX| +2348012345678   |
| Uganda   | +256XXXXXXXXX | +256712345678    |
| Tanzania | +255XXXXXXXXX | +255712345678    |
| Ghana    | +233XXXXXXXXX | +233201234567    |
| Rwanda   | +250XXXXXXXXX | +250781234567    |

> All numbers must be in **international E.164 format** — Supabase Auth enforces this automatically.

---

## Switching from Sandbox to Production

1. Log in to Africa's Talking and switch to your **production app**
2. Generate a new **production API key** under Settings → API Key
3. Update your Supabase secrets:

```bash
supabase secrets set AT_API_KEY="your_live_api_key"
supabase secrets set AT_USERNAME="your_production_username"
```

The function automatically uses the correct endpoint based on whether `AT_USERNAME` is `"sandbox"` or not.

---

## Error Handling

| Scenario | Behavior |
|---|---|
| Missing env vars | Returns 500 with descriptive error |
| Invalid hook signature | Returns 401 Unauthorized |
| Africa's Talking API error | Returns 500 with AT error message |
| Delivery failure (non-101 status code) | Returns 500 with AT status details |
| Missing phone or OTP in payload | Returns 400 Bad Request |

---

## Related Resources

- [Africa's Talking SMS API Docs](https://developers.africastalking.com/docs/sms/overview)
- [Africa's Talking Dashboard](https://account.africastalking.com)
- [Supabase Send SMS Hook Docs](https://supabase.com/docs/guides/auth/auth-hooks/send-sms-hook)
- [Supabase Edge Functions Docs](https://supabase.com/docs/guides/functions)
- [Contributing Regional SMS Providers — Supabase Auth Issue #1582](https://github.com/supabase/auth/issues/1582)

---

## Contributing

PRs and issues welcome. If you use this in production and have improvements (error handling, additional AT features, etc.), please open a pull request.

---

## License

MIT
