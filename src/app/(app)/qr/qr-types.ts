/** Type values are the exact DataBrandix /account/qrcode filter list. Moved here from actions.ts: "use server" files may only export async functions. */
export const QR_TYPES = [
  "Email",
  "Event",
  "Location",
  "PayPal",
  "Skype",
  "SMS",
  "Phone",
  "Text",
  "UPI",
  "URL",
  "WhatsApp",
  "WiFi",
  "Zoom",
] as const;
