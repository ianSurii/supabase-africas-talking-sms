import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createHmac } from "https://deno.land/std@0.168.0/node/crypto.ts";

// ─── Types ────────────────────────────────────────────────────────────────────

interface WebhookPayload {
  user: {
    id: string;
    phone: string;
  };
  sms: {
    otp: string;
    token_hash: string;
    token: string;
  };
}

interface ATSmsResponse {
  SMSMessageData: {
    Message: string;
    Recipients: Array<{
      statusCode: number;
      number: string;
      cost: string;
      status: string;
      messageId: string;
    }>;
  };
}

// ─── Signature Verification ───────────────────────────────────────────────────

function verifySignature(
  payload: string,
  signature: string,
  secret: string
): boolean {
  try {
    // Secret format: v1,whsec_<base64>
    const secretParts = secret.split(",");
    if (secretParts.length !== 2 || secretParts[0] !== "v1") {
      console.error("Invalid secret format. Expected: v1,whsec_<base64>");
      return false;
    }

    const base64Secret = secretParts[1].replace("whsec_", "");
    const keyBytes = atob(base64Secret);
    const keyArray = new Uint8Array(keyBytes.length);
    for (let i = 0; i < keyBytes.length; i++) {
      keyArray[i] = keyBytes.charCodeAt(i);
    }

    const hmac = createHmac("sha256", Buffer.from(keyArray));
    hmac.update(payload);
    const expectedSig = "v1=" + hmac.digest("hex");

    return expectedSig === signature;
  } catch (err) {
    console.error("Signature verification error:", err);
    return false;
  }
}

// ─── Africa's Talking SMS Sender ──────────────────────────────────────────────

async function sendSmsViaAfricasTalking(
  phone: string,
  message: string
): Promise<ATSmsResponse> {
  const apiKey = Deno.env.get("AT_API_KEY");
  const username = Deno.env.get("AT_USERNAME");
  const senderId = Deno.env.get("AT_SENDER_ID") ?? ""; // optional

  if (!apiKey || !username) {
    throw new Error("Missing AT_API_KEY or AT_USERNAME environment variables.");
  }

  // Africa's Talking uses sandbox vs live endpoints
  const isSandbox = username === "sandbox";
  const endpoint = isSandbox
    ? "https://api.sandbox.africastalking.com/version1/messaging"
    : "https://api.africastalking.com/version1/messaging";

  const params = new URLSearchParams({
    username,
    to: phone,
    message,
    ...(senderId && { from: senderId }),
  });

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      apiKey,
      Accept: "application/json",
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: params.toString(),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `Africa's Talking API error [${response.status}]: ${errorText}`
    );
  }

  const data: ATSmsResponse = await response.json();

  // Check if the recipient actually received the message
  const recipient = data.SMSMessageData?.Recipients?.[0];
  if (!recipient) {
    throw new Error("No recipient data returned from Africa's Talking.");
  }

  if (recipient.statusCode !== 101) {
    throw new Error(
      `Africa's Talking delivery failed. Status: ${recipient.status} (code: ${recipient.statusCode})`
    );
  }

  return data;
}

// ─── Main Handler ─────────────────────────────────────────────────────────────

serve(async (req: Request) => {
  // Only accept POST requests
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  try {
    const rawBody = await req.text();

    // Verify webhook signature from Supabase Auth
    const hookSecret = Deno.env.get("SEND_SMS_HOOK_SECRET");
    if (hookSecret) {
      const signature = req.headers.get("x-supabase-signature") ?? "";
      if (!verifySignature(rawBody, signature, hookSecret)) {
        console.error("Invalid webhook signature.");
        return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }
    }

    const payload: WebhookPayload = JSON.parse(rawBody);

    const phone = payload?.user?.phone;
    const otp = payload?.sms?.otp;

    if (!phone || !otp) {
      return new Response(
        JSON.stringify({ error: "Missing phone or OTP in payload." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    // Compose the SMS message
    const message = `Your verification code is: ${otp}. Do not share this code with anyone.`;

    console.log(`Sending OTP SMS to ${phone} via Africa's Talking...`);

    const result = await sendSmsViaAfricasTalking(phone, message);

    console.log(
      `SMS sent successfully. MessageID: ${result.SMSMessageData.Recipients[0].messageId}`
    );

    // Supabase Auth expects an empty 200 response on success
    return new Response(JSON.stringify({}), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("Error in send-sms hook:", err);
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : "Internal server error",
      }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
});
