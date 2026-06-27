# Phase 10 — The Smart UI Upgrade (Numpad & Haptics)

> Goal: Make the "Add Transaction" experience frictionless by removing the need to tap into native keyboards. Implement a native-feeling Numpad and wire up Telegram's Haptic Feedback engine.

## Scope of this phase
1. **Numpad First UI**: Replace the native `<input type="number">` with a custom 12-key Numpad (1-9, 0, dot, backspace).
2. **Haptics**: Fire a light haptic impact on category selection, numpad taps, currency toggle, and expense/income segment changes.
3. **Save Button Validation**: Save button is disabled until amount > 0 AND a category is selected.

---

# Phase 11 — Frictionless AI Entry (Voice & OCR)

> Goal: Allow users to send voice notes or receipts to the bot for automatic expense logging without manual data entry.

## Scope of this phase
1. Integrate OpenAI API in backend (`LuyKnhom.Api`).
2. Update Bot to handle `UpdateType.Message` with Voice attachments (transcribe with Whisper, parse intent with ChatGPT).
3. (Optional) Mini App receipt upload feature using GPT-4 Vision to extract amount, date, and category.

---

# Phase 12 — Smart Reminders & Inline Bill Split

> Goal: Provide actionable insights instead of static numbers, and make the bot highly social.

## Scope of this phase
1. **Safe to Spend**: Calculate daily budget left on the Mini App home screen.
2. **Inline Bot**: Implement Telegram Inline Queries (`@LuyKnhomBot 20000 4`) to split bills in group chats with an instant Bakong KHQR code.
