import assert from "node:assert/strict";
import { test } from "node:test";
import { linkWhatsapp } from "./whatsapp.ts";

test("link do WhatsApp: 55, o número e o texto codificado", () => {
  assert.equal(linkWhatsapp("33999998888"), "https://wa.me/5533999998888");
  assert.equal(linkWhatsapp("33999998888", ""), "https://wa.me/5533999998888");
  assert.equal(linkWhatsapp("3332714455", "Oi & até?\n10% #1"), "https://wa.me/553332714455?text=Oi%20%26%20at%C3%A9%3F%0A10%25%20%231");
});
