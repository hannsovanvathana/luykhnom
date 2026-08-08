using System.Globalization;
using LuyKnhom.Api.Data;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Entities;
using LuyKnhom.Api.Services;
using Microsoft.EntityFrameworkCore;
using Telegram.Bot;
using Telegram.Bot.Types;
using Telegram.Bot.Types.ReplyMarkups;

namespace LuyKnhom.Api.Services.Bot;

public partial class TelegramBotHostedService
{
    /// <summary>Handles inline-button taps. Currently: quick-add Undo (qa_undo_{id}), debtor reporting paid (debt_paid_{id}), and owner confirming/rejecting.</summary>
    private async Task HandleCallbackQueryAsync(ITelegramBotClient bot, CallbackQuery cq, CancellationToken ct)
    {
        var data = cq.Data ?? string.Empty;

        if (data.StartsWith("menu_"))
        {
            await HandleMenuCallbackAsync(bot, cq, data["menu_".Length..], ct);
            return;
        }

        if (data.StartsWith("sp_"))
        {
            await HandleReceiptSplitCallbackAsync(bot, cq, data, ct);
            return;
        }

        // One-tap preset from /quick — logs the expense instantly.
        if (data.StartsWith("preset_") && int.TryParse(data["preset_".Length..], out var presetIdx))
        {
            using var scope = _scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var prefsService = scope.ServiceProvider.GetRequiredService<IUserPreferenceService>();

            var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == cq.From.Id, ct);
            if (user is null)
            {
                await bot.AnswerCallbackQuery(cq.Id, "រកមិនឃើញគណនី", cancellationToken: ct);
                return;
            }

            var presets = await prefsService.GetPresetsAsync(user.Id);
            if (presetIdx < 0 || presetIdx >= presets.Count)
            {
                await bot.AnswerCallbackQuery(cq.Id, "ប៊ូតុងនេះផុតកំណត់ហើយ — ប្រើ /quick ម្ដងទៀត។", cancellationToken: ct);
                return;
            }

            var preset = presets[presetIdx];
            await bot.AnswerCallbackQuery(cq.Id, $"កំពុងកត់ត្រា {preset.Label}…", cancellationToken: ct);
            var presetChatId = cq.Message?.Chat.Id ?? cq.From.Id;
            await HandleParsedQuickAddAsync(presetChatId, cq.From.Id,
                new QuickAdd(preset.Label, preset.AmountMinor, preset.Currency, TransactionType.Expense),
                cq.Message?.MessageId ?? 0, ct);
            return;
        }
        
        // Teach-once product flow: user decides whether to save the unrecognized photo.
        if (data is "teach_yes" or "teach_no")
        {
            if (data == "teach_no" || !_pendingTeach.TryGetValue(cq.From.Id, out var teach))
            {
                _pendingTeach.TryRemove(cq.From.Id, out _);
                await bot.AnswerCallbackQuery(cq.Id, cancellationToken: ct);
                if (cq.Message is { } mNo)
                {
                    var txt = data == "teach_no" ? "មិនរក្សាទុកទេ។" : "ប៊ូតុងនេះផុតកំណត់ហើយ — សូមផ្ញើរូបម្ដងទៀត។";
                    try { await bot.EditMessageText(mNo.Chat.Id, mNo.MessageId, txt, cancellationToken: ct); } catch { }
                }
                return;
            }

            teach.Awaiting = true;
            await bot.AnswerCallbackQuery(cq.Id, cancellationToken: ct);
            if (cq.Message is { } mYes)
            {
                try
                {
                    await bot.EditMessageText(mYes.Chat.Id, mYes.MessageId,
                        "សូមវាយ ឈ្មោះ និង តម្លៃ របស់ផលិតផលនេះ ឧ. \"កាហ្វេ 5000\" ឬ \"Coffee $1.5\"។",
                        cancellationToken: ct);
                }
                catch { }
            }
            return;
        }

        // One-tap log of a just-taught product at its saved price/category.
        if (data.StartsWith("prodlog_") && long.TryParse(data["prodlog_".Length..], out var prodId))
        {
            using var prodScope = _scopes.CreateScope();
            var prodDb = prodScope.ServiceProvider.GetRequiredService<AppDbContext>();
            var productService = prodScope.ServiceProvider.GetRequiredService<IProductService>();

            var prodUser = await prodDb.Users.FirstOrDefaultAsync(u => u.TelegramUserId == cq.From.Id, ct);
            if (prodUser is null)
            {
                await bot.AnswerCallbackQuery(cq.Id, "រកមិនឃើញគណនី", cancellationToken: ct);
                return;
            }

            var tx = await productService.LogAsync(prodUser.Id, prodId, ct);
            await bot.AnswerCallbackQuery(cq.Id, tx is null ? "រកមិនឃើញផលិតផលនេះទេ" : "បានកត់ត្រា", cancellationToken: ct);
            if (tx is not null && cq.Message is { } mLog)
            {
                try
                {
                    await bot.EditMessageText(mLog.Chat.Id, mLog.MessageId,
                        $"បានកត់ត្រា {FormatMinor(tx.Amount.AmountMinor, tx.Amount.Currency)}។ ផ្ញើរូបវាមកម្ដងទៀត ពេលទិញលើកក្រោយ!",
                        cancellationToken: ct);
                }
                catch { }
            }
            return;
        }

        if (data == "sub_ignore")
        {
            await bot.AnswerCallbackQuery(cq.Id, "មិនបានកត់ត្រាទេ", cancellationToken: ct);
            if (cq.Message is { } msgIgnore)
            {
                try { await bot.EditMessageText(msgIgnore.Chat.Id, msgIgnore.MessageId, "បានបដិសេធមិនកត់ត្រាការចំណាយនេះ។", cancellationToken: ct); } catch { }
            }
            return;
        }

        if (data.StartsWith("sub_log_"))
        {
            var parts = data.Split('_', 6); // sub_log_amount_curr_catId_name
            if (parts.Length == 6 && long.TryParse(parts[2], out var amountMinor))
            {
                var currency = parts[3];
                var catId = long.TryParse(parts[4], out var c) ? c : (long?)null;
                var name = System.Net.WebUtility.UrlDecode(parts[5]);
                
                using var scope = _scopes.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                var txService = scope.ServiceProvider.GetRequiredService<ITransactionService>();
                
                var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == cq.From.Id, ct);
                if (user is not null)
                {
                    var rate = currency == "USD" ? _options.UsdToKhrRate : 1m;
                    await txService.CreateAsync(user.Id, new CreateTransactionDto(
                        TransactionType.Expense, amountMinor, currency, catId, name, DateTime.UtcNow, rate));
                        
                    await bot.AnswerCallbackQuery(cq.Id, "បានកត់ត្រារួចរាល់", cancellationToken: ct);
                    if (cq.Message is { } msgLog)
                    {
                        var amtStr = currency == "USD" ? $"${amountMinor/100m:N2}" : $"{amountMinor}៛";
                        try { await bot.EditMessageText(msgLog.Chat.Id, msgLog.MessageId, $"បានកត់ត្រាការចំណាយ {amtStr} សម្រាប់ {name} រួចរាល់។", cancellationToken: ct); } catch { }
                    }
                }
                else
                {
                    await bot.AnswerCallbackQuery(cq.Id, "រកមិនឃើញគណនី", cancellationToken: ct);
                }
            }
            return;
        }

        if (data.StartsWith("qa_undo_") && long.TryParse(data["qa_undo_".Length..], out var txId))
        {
            using var scope = _scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var txService = scope.ServiceProvider.GetRequiredService<ITransactionService>();

            var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == cq.From.Id, ct);
            var deleted = user is not null && await txService.DeleteAsync(user.Id, txId);

            await bot.AnswerCallbackQuery(cq.Id, deleted ? "បានលុប" : "លុបមិនបាន", cancellationToken: ct);
            if (deleted && cq.Message is { } msg)
            {
                var msgIds = new List<int> { msg.MessageId };
                if (msg.ReplyToMessage is { } replyToMsg)
                    msgIds.Add(replyToMsg.MessageId);
                try { await bot.DeleteMessages(msg.Chat.Id, msgIds, cancellationToken: ct); } catch { }
            }
            return;
        }

        if (data.StartsWith("qa_cat_"))
        {
            var parts = data.Split('_');
            if (parts.Length == 4 && long.TryParse(parts[2], out var txIdCat))
            {
                var kw = parts[3];
                using var scope = _scopes.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                
                var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == cq.From.Id, ct);
                var tx = user is not null ? await db.Transactions.FirstOrDefaultAsync(t => t.Id == txIdCat && t.UserId == user.Id, ct) : null;
                
                if (tx is not null && user is not null)
                {
                    var terms = QuickAddCategoryMatcher.Synonyms(kw);
                    var cats = await db.Categories.Where(c => (c.UserId == null || c.UserId == user.Id) && c.Type == tx.Type).ToListAsync(ct);
                    var category = cats.FirstOrDefault(c => terms.Any(t =>
                        c.NameKh.Contains(t, StringComparison.OrdinalIgnoreCase) ||
                        (!string.IsNullOrEmpty(c.NameEn) && c.NameEn.Contains(t, StringComparison.OrdinalIgnoreCase)) ||
                        t.Contains(c.NameKh, StringComparison.OrdinalIgnoreCase)));
                        
                    if (category is not null)
                    {
                        tx.CategoryId = category.Id;
                        await db.SaveChangesAsync(ct);

                        // Explicit user choice — teach the keyword→category memory.
                        var categoryMemory = scope.ServiceProvider.GetRequiredService<ICategoryMemoryService>();
                        await categoryMemory.RecordAsync(user.Id, tx.Note, category.Id);

                        await bot.AnswerCallbackQuery(cq.Id, $"បានប្តូរទៅ {category.NameKh}", cancellationToken: ct);
                        
                        if (cq.Message is { } msg)
                        {
                            var text = msg.Text ?? "";
                            text = System.Text.RegularExpressions.Regex.Replace(text, @"·.*(?=\n)", $"· {category.NameKh}");
                            try { await bot.EditMessageText(msg.Chat.Id, msg.MessageId, text, replyMarkup: msg.ReplyMarkup, cancellationToken: ct); } catch { }
                        }
                    }
                    else
                    {
                        await bot.AnswerCallbackQuery(cq.Id, "រកមិនឃើញប្រភេទនេះទេ", cancellationToken: ct);
                    }
                }
                else
                {
                    await bot.AnswerCallbackQuery(cq.Id, "រកមិនឃើញប្រតិបត្តិការទេ", cancellationToken: ct);
                }
            }
            return;
        }

        // "Ask AI with this message" on the didn't-understand fallback: forward the
        // parked text to the same answer engine as /ask.
        if (data == "qa_askpend")
        {
            await bot.AnswerCallbackQuery(cq.Id, cancellationToken: ct);
            var chatIdAsk = cq.Message?.Chat.Id ?? cq.From.Id;
            if (_pendingAsk.TryRemove(chatIdAsk, out var askText) && !string.IsNullOrWhiteSpace(askText))
            {
                await SendAskAsync(chatIdAsk, cq.From.Id, askText, ct);
            }
            else if (_sender.Client is not null)
            {
                await _sender.Client.SendMessage(chatIdAsk, "សារនេះផុតកំណត់ហើយ — សូមផ្ញើម្ដងទៀត។", cancellationToken: ct);
            }
            return;
        }

        // Quick-add "កាបូប": swap the confirm keyboard for the user's wallet list.
        if (data.StartsWith("qa_wallet_") && long.TryParse(data["qa_wallet_".Length..], out var txIdW))
        {
            using var scope = _scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == cq.From.Id, ct);
            var wallets = user is null
                ? new List<Wallet>()
                : await db.Wallets.Where(w => w.UserId == user.Id).OrderBy(w => w.Id).Take(6).ToListAsync(ct);

            if (wallets.Count == 0)
            {
                await bot.AnswerCallbackQuery(cq.Id, "មិនទាន់មានកាបូបទេ — បង្កើតក្នុងកម្មវិធីសិន", cancellationToken: ct);
                return;
            }

            // Two wallets per row, then a "no wallet" row. Choosing anything restores
            // the normal keyboard, so this stays a quick two-tap detour.
            var rows = wallets.Chunk(2)
                .Select(pair => (IEnumerable<InlineKeyboardButton>)pair
                    .Select(w => InlineKeyboardButton.WithCallbackData(w.Name, $"qa_setw_{txIdW}_{w.Id}"))
                    .ToList())
                .ToList();
            rows.Add(new[] { InlineKeyboardButton.WithCallbackData("គ្មានកាបូប", $"qa_setw_{txIdW}_0") });

            await bot.AnswerCallbackQuery(cq.Id, cancellationToken: ct);
            if (cq.Message is { } mW)
            {
                try
                {
                    await bot.EditMessageReplyMarkup(mW.Chat.Id, mW.MessageId,
                        new InlineKeyboardMarkup(rows), cancellationToken: ct);
                }
                catch { /* markup unchanged / message gone — nothing to do */ }
            }
            return;
        }

        // Quick-add wallet chosen: assign it and restore the standard keyboard.
        if (data.StartsWith("qa_setw_"))
        {
            var parts = data.Split('_');
            if (parts.Length == 4 && long.TryParse(parts[2], out var txIdSet) && long.TryParse(parts[3], out var walletIdSet))
            {
                using var scope = _scopes.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == cq.From.Id, ct);
                var tx = user is not null
                    ? await db.Transactions.FirstOrDefaultAsync(t => t.Id == txIdSet && t.UserId == user.Id, ct)
                    : null;
                if (tx is null)
                {
                    await bot.AnswerCallbackQuery(cq.Id, "រកមិនឃើញប្រតិបត្តិការទេ", cancellationToken: ct);
                    return;
                }

                Wallet? wallet = null;
                if (walletIdSet != 0)
                {
                    wallet = await db.Wallets.FirstOrDefaultAsync(w => w.Id == walletIdSet && w.UserId == user!.Id, ct);
                    if (wallet is null)
                    {
                        await bot.AnswerCallbackQuery(cq.Id, "រកមិនឃើញកាបូបទេ", cancellationToken: ct);
                        return;
                    }
                }

                tx.WalletId = wallet?.Id;
                await db.SaveChangesAsync(ct);
                await bot.AnswerCallbackQuery(cq.Id,
                    wallet is null ? "បានដកចេញពីកាបូប" : $"បានដាក់ក្នុង {wallet.Name}", cancellationToken: ct);

                if (cq.Message is { } mSet)
                {
                    // Replace (or append) the "កាបូប៖ …" line and bring the normal buttons back.
                    var text = mSet.Text ?? "";
                    text = System.Text.RegularExpressions.Regex.Replace(text, @"\n?កាបូប៖ [^\n]*", "");
                    if (wallet is not null) text += $"\nកាបូប៖ {wallet.Name}";
                    var keyboard = new InlineKeyboardMarkup(BuildQuickAddKeyboard(tx.Id, tx.Type));
                    try { await bot.EditMessageText(mSet.Chat.Id, mSet.MessageId, text, replyMarkup: keyboard, cancellationToken: ct); }
                    catch { /* message gone — nothing to do */ }
                }
            }
            return;
        }

        if (data.StartsWith("debt_snooze_") && long.TryParse(data["debt_snooze_".Length..], out var snoozeDebtId))
        {
            using var scope = _scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var debt = await db.Debts.FirstOrDefaultAsync(d => d.Id == snoozeDebtId, ct);
            if (debt is not null)
            {
                // Setting LastRemindedAt to tomorrow effectively snoozes it
                debt.LastRemindedAt = DateTime.UtcNow.AddDays(1);
                await db.SaveChangesAsync(ct);
                await bot.AnswerCallbackQuery(cq.Id, "បានពន្យាពេល១ថ្ងៃ", cancellationToken: ct);
                if (cq.Message is { } msg)
                {
                    try { await bot.EditMessageReplyMarkup(msg.Chat.Id, msg.MessageId, replyMarkup: null, cancellationToken: ct); }
                    catch { }
                }
            }
            else
            {
                await bot.AnswerCallbackQuery(cq.Id, "រកមិនឃើញបំណុលនេះទេ", cancellationToken: ct);
            }
            return;
        }

        // Debtor taps "សងមួយផ្នែក" → ask them to type the amount (edit the same message).
        if (data.StartsWith("debt_partial_") && long.TryParse(data["debt_partial_".Length..], out var partialReqDebtId))
        {
            _pendingPartial[cq.From.Id] = partialReqDebtId;
            _chatSessions[cq.Message?.Chat.Id ?? cq.From.Id] =
                new ChatSession(ChatSessionState.AwaitingPartialAmount, partialReqDebtId.ToString());
            await bot.AnswerCallbackQuery(cq.Id, cancellationToken: ct);
            if (cq.Message is { } pm)
            {
                try
                {
                    await bot.EditMessageText(pm.Chat.Id, pm.MessageId,
                        "សូមវាយចំនួនទឹកប្រាក់ដែលអ្នកបានសង (ឧ. 20000)៖",
                        replyMarkup: null, cancellationToken: ct);
                }
                catch
                {
                    // fallback: send new if edit fails (message too old, etc.)
                    await bot.SendMessage(pm.Chat.Id, "សូមវាយចំនួនទឹកប្រាក់ដែលអ្នកបានសង (ឧ. 20000)៖", cancellationToken: ct);
                }
            }
            return;
        }

        // Debtor reports full payment.
        if (data.StartsWith("debt_paid_") && long.TryParse(data["debt_paid_".Length..], out var debtId))
        {
            var (sent, statusMsg) = await NotifyOwnerOfReportedPaymentAsync(bot, debtId, null, ct);
            await bot.AnswerCallbackQuery(cq.Id, statusMsg, cancellationToken: ct);
            if (sent && cq.Message is { } msg)
            {
                try { await bot.EditMessageReplyMarkup(msg.Chat.Id, msg.MessageId, replyMarkup: null, cancellationToken: ct); }
                catch { }
            }
            return;
        }

        // Owner confirms a reported payment. Data: debt_confirm_{id} (full) or debt_confirm_{id}_{amountMinor}.
        if (data.StartsWith("debt_confirm_"))
        {
            var confirmParts = data["debt_confirm_".Length..].Split('_');
            if (!long.TryParse(confirmParts[0], out var debtIdConfirm))
            {
                await bot.AnswerCallbackQuery(cq.Id, cancellationToken: ct);
                return;
            }
            long? reportedAmount = confirmParts.Length > 1 && long.TryParse(confirmParts[1], out var ra) ? ra : null;

            using var scope = _scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var debtService = scope.ServiceProvider.GetRequiredService<IDebtService>();

            var debt = await db.Debts
                .Include(d => d.Person)
                .Include(d => d.User)
                .Include(d => d.Payments)
                .FirstOrDefaultAsync(d => d.Id == debtIdConfirm, ct);

            if (debt is null)
            {
                await bot.AnswerCallbackQuery(cq.Id, "រកមិនឃើញបំណុលនេះទេ", cancellationToken: ct);
                return;
            }

            // Security check: only the owner can confirm
            if (debt.User.TelegramUserId != cq.From.Id)
            {
                await bot.AnswerCallbackQuery(cq.Id, "គ្មានសិទ្ធិបញ្ជាក់បំណុលនេះទេ", showAlert: true, cancellationToken: ct);
                return;
            }

            var remaining = debt.PrincipalMinor - debt.Payments
                .Where(p => p.VerificationStatus == PaymentVerificationStatus.Approved).Sum(p => p.AmountMinor);
            if (remaining <= 0)
            {
                await bot.AnswerCallbackQuery(cq.Id, "បានសងរួចរាល់ហើយ", cancellationToken: ct);
                if (cq.Message is { } msg)
                {
                    await bot.EditMessageText(msg.Chat.Id, msg.MessageId, $"បំណុលនេះត្រូវបានសងរួចរាល់ហើយ ({FormatMinor(debt.PrincipalMinor, debt.Currency)})", cancellationToken: ct);
                }
                return;
            }

            var toRecord = reportedAmount is { } r ? Math.Min(r, remaining) : remaining;
            var amountText = FormatMinor(toRecord, debt.Currency);
            await debtService.RecordPaymentAsync(debt.UserId, debt.Id, new RecordPaymentDto(toRecord, debt.Currency, "confirmed via bot", null));

            await bot.AnswerCallbackQuery(cq.Id, "បានកត់ត្រាការសង", cancellationToken: ct);
            if (cq.Message is { } msgConfirm)
            {
                var leftover = remaining - toRecord;
                var tail = leftover > 0 ? $" (នៅសល់ {FormatMinor(leftover, debt.Currency)})" : "";
                await bot.EditMessageText(msgConfirm.Chat.Id, msgConfirm.MessageId, $"បានកត់ត្រាការសង {amountText} ពី {debt.Person.Name}{tail}", cancellationToken: ct);
            }
            return;
        }

        if (data.StartsWith("debt_reject_") && long.TryParse(data["debt_reject_".Length..], out var debtIdReject))
        {
            using var scope = _scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

            var debt = await db.Debts
                .Include(d => d.Person)
                .Include(d => d.User)
                .FirstOrDefaultAsync(d => d.Id == debtIdReject, ct);

            if (debt is null)
            {
                await bot.AnswerCallbackQuery(cq.Id, "រកមិនឃើញបំណុលនេះទេ", cancellationToken: ct);
                return;
            }

            // Security check: only the owner can reject
            if (debt.User.TelegramUserId != cq.From.Id)
            {
                await bot.AnswerCallbackQuery(cq.Id, "គ្មានសិទ្ធិបដិសេធទេ", showAlert: true, cancellationToken: ct);
                return;
            }

            await bot.AnswerCallbackQuery(cq.Id, "បានបដិសេធ", cancellationToken: ct);
            if (cq.Message is { } msgReject)
            {
                await bot.EditMessageText(msgReject.Chat.Id, msgReject.MessageId, $"មិនទាន់ទទួលការទូទាត់ពី {debt.Person.Name} ទេ", cancellationToken: ct);
            }
            return;
        }

        // /debts list — owner fires a reminder for one debt.
        if (data.StartsWith("debt_remind_") && long.TryParse(data["debt_remind_".Length..], out var remindDebtId))
        {
            using var scope = _scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var reminder = scope.ServiceProvider.GetRequiredService<Services.Bot.IDebtReminderService>();

            var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == cq.From.Id, ct);
            if (user is null)
            {
                await bot.AnswerCallbackQuery(cq.Id, "រកមិនឃើញគណនី", cancellationToken: ct);
                return;
            }
            var r = await reminder.RemindAsync(user.Id, remindDebtId, manual: true);
            var ok = r.Channel != Services.Bot.ReminderChannel.Skipped;
            await bot.AnswerCallbackQuery(cq.Id, ok ? "បានរំលឹក" : (r.Message ?? "រំលឹកមិនបាន"), cancellationToken: ct);
            return;
        }

        // /debts list — owner shows the KHQR for one debt.
        if (data.StartsWith("debt_khqr_") && long.TryParse(data["debt_khqr_".Length..], out var khqrDebtId))
        {
            await bot.AnswerCallbackQuery(cq.Id, cancellationToken: ct);
            if (cq.Message is { } m) await SendKhqrForDebtAsync(m.Chat.Id, khqrDebtId, ct);
            return;
        }

        // /debts list — owner marks a debt fully settled (records the remaining balance).
        if (data.StartsWith("debt_settle_") && long.TryParse(data["debt_settle_".Length..], out var settleDebtId))
        {
            using var scope = _scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var debtService = scope.ServiceProvider.GetRequiredService<IDebtService>();

            var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == cq.From.Id, ct);
            var debt = user is not null
                ? await db.Debts.Include(d => d.Person).Include(d => d.Payments)
                    .FirstOrDefaultAsync(d => d.Id == settleDebtId && d.UserId == user.Id, ct)
                : null;
            if (debt is null)
            {
                await bot.AnswerCallbackQuery(cq.Id, "រកមិនឃើញបំណុលនេះទេ", cancellationToken: ct);
                return;
            }

            var remaining = debt.PrincipalMinor - debt.Payments
                .Where(p => p.VerificationStatus == PaymentVerificationStatus.Approved).Sum(p => p.AmountMinor);
            if (remaining <= 0)
            {
                await bot.AnswerCallbackQuery(cq.Id, "បានសងរួចហើយ", cancellationToken: ct);
                return;
            }

            await debtService.RecordPaymentAsync(user!.Id, debt.Id,
                new RecordPaymentDto(remaining, debt.Currency, "settled via /debts", null));
            await bot.AnswerCallbackQuery(cq.Id, "បានកត់ត្រាសងពេញ", cancellationToken: ct);
            if (cq.Message is { } msgSettle)
            {
                try
                {
                    await bot.EditMessageText(msgSettle.Chat.Id, msgSettle.MessageId,
                        $"{debt.Person.Name} បានសង {FormatMinor(debt.PrincipalMinor, debt.Currency)} ពេញលេញ", cancellationToken: ct);
                }
                catch { }
            }
            return;
        }

        // Owner taps "Request Payment" on a debt → generate KHQR and send it.
        if (data.StartsWith("debt_request_") && long.TryParse(data["debt_request_".Length..], out var requestDebtId))
        {
            using var scope = _scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var debtReq = scope.ServiceProvider.GetRequiredService<IDebtRequestService>();
            var cardRenderer = scope.ServiceProvider.GetRequiredService<IKhqrCardRenderer>();

            var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == cq.From.Id, ct);
            var result = user is not null
                ? await debtReq.GeneratePaymentRequestAsync(user.Id, requestDebtId, ct)
                : null;
            if (result is null)
            {
                await bot.AnswerCallbackQuery(cq.Id,
                    "មិនអាចបង្កើតការស្នើសុំបានទេ (បំណុលបានសងរួច ឬ Bakong មិនបានកំណត់)", cancellationToken: ct);
                return;
            }

            await bot.AnswerCallbackQuery(cq.Id, cancellationToken: ct);
            var requestChatId = cq.Message?.Chat.Id ?? cq.From.Id;
            try
            {
                var card = RenderKhqrCardOrQr(cardRenderer, OwnerName(user), result);
                using var ms = new MemoryStream(card);
                await bot.SendPhoto(requestChatId, InputFile.FromStream(ms, "khqr.png"),
                    caption: $"សូមជួយសង {FormatMinor(result.Amount.AmountMinor, result.Amount.Currency)} តាម KHQR។",
                    cancellationToken: ct);
            }
            catch (Exception ex)
            {
                _log.LogWarning(ex, "debt_request KHQR send failed for debt {DebtId}", requestDebtId);
                await bot.SendMessage(requestChatId, "មិនអាចបង្កើត KHQR បានទេ។", cancellationToken: ct);
            }
            return;
        }

        await bot.AnswerCallbackQuery(cq.Id, cancellationToken: ct);
    }

    /// <summary>
    /// DMs the debt owner that the debtor reported a payment (full when amount is null),
    /// with confirm/reject buttons. Returns (sent, Khmer status line for the debtor).
    /// </summary>
    private async Task<(bool Sent, string Status)> NotifyOwnerOfReportedPaymentAsync(
        ITelegramBotClient bot, long debtId, long? specifiedAmountMinor, CancellationToken ct)
    {
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var notificationService = scope.ServiceProvider.GetRequiredService<INotificationService>();

        var debt = await db.Debts
            .Include(d => d.Person).Include(d => d.User).Include(d => d.Payments)
            .FirstOrDefaultAsync(d => d.Id == debtId, ct);
        if (debt is null) return (false, "រកមិនឃើញបំណុលនេះទេ");

        var remaining = debt.PrincipalMinor - debt.Payments
            .Where(p => p.VerificationStatus == PaymentVerificationStatus.Approved).Sum(p => p.AmountMinor);
        if (remaining <= 0) return (false, "បំណុលនេះត្រូវបានសងរួចរាល់ហើយ");

        var amount = specifiedAmountMinor is { } a ? Math.Min(a, remaining) : remaining;
        if (amount <= 0) return (false, "ចំនួនមិនត្រឹមត្រូវ");

        var ownerChatId = debt.User.TelegramUserId;
        if (ownerChatId is null) return (false, "ម្ចាស់បំណុលមិនមាន Telegram bot ទេ");

        var amountText = FormatMinor(amount, debt.Currency);
        try
        {
            await notificationService.CreateAsync(debt.UserId, "ការទូទាត់បំណុល",
                $"{debt.Person.Name} ប្រាប់ថាបានសង {amountText}", $"/debts/{debtId}");
        }
        catch (Exception ex) { _log.LogError(ex, "Failed to create notification for debt {DebtId}", debtId); }

        var text = $"{debt.Person.Name} ប្រាប់ថាបានសង {amountText}។\nតើអ្នកចង់បញ្ជាក់ថាទទួលបានឬទេ?";
        var kb = new InlineKeyboardMarkup(new[]
        {
            new[]
            {
                InlineKeyboardButton.WithCallbackData("បញ្ជាក់ទទួល", $"debt_confirm_{debtId}_{amount}"),
                InlineKeyboardButton.WithCallbackData("មិនទាន់", $"debt_reject_{debtId}")
            }
        });
        try
        {
            await bot.SendMessage(ownerChatId.Value, text, replyMarkup: kb, cancellationToken: ct);
            return (true, "បានផ្ញើទៅម្ចាស់បំណុល");
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Failed to DM owner {OwnerChatId}", ownerChatId);
            return (false, "មិនអាចផ្ញើទៅម្ចាស់បំណុលបានទេ");
        }
    }

    /// <summary>Handles a debtor's free-text amount after they tapped "សងមួយផ្នែក".</summary>
    private async Task HandlePartialAmountReplyAsync(long chatId, long debtorTgId, long debtId, string text, CancellationToken ct)
    {
        if (_sender.Client is null) return;

        var cleaned = text.Replace(",", "").Replace("$", "").Replace("៛", "").Trim();
        if (!decimal.TryParse(cleaned, NumberStyles.Any, CultureInfo.InvariantCulture, out var val) || val <= 0)
        {
            // Keep them pending so they can simply retry with a valid number.
            await _sender.Client.SendMessage(chatId, "សូមវាយលេខឱ្យបានត្រឹមត្រូវ (ឧ. 20000)។", cancellationToken: ct);
            return;
        }

        _pendingPartial.TryRemove(debtorTgId, out _);

        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var debt = await db.Debts.FirstOrDefaultAsync(d => d.Id == debtId, ct);
        if (debt is null)
        {
            await _sender.Client.SendMessage(chatId, "រកមិនឃើញបំណុលនេះទេ។", cancellationToken: ct);
            return;
        }

        var amountMinor = string.Equals(debt.Currency, "USD", StringComparison.OrdinalIgnoreCase)
            ? (long)Math.Round(val * 100)
            : (long)Math.Round(val);

        var (_, status) = await NotifyOwnerOfReportedPaymentAsync(_sender.Client, debtId, amountMinor, ct);
        await _sender.Client.SendMessage(chatId, status, cancellationToken: ct);
    }

    private async Task SendReceiptSplitMenuAsync(ReceiptSplitSession session, CancellationToken ct)
    {
        var rows = new List<IEnumerable<InlineKeyboardButton>>();

        for (int i = 0; i < session.Receipt.Items.Count; i++)
        {
            var item = session.Receipt.Items[i];
            var assignedId = session.ItemAssignments.GetValueOrDefault(i, 0);
            var assignedName = assignedId == 0 ? "ខ្ញុំ" : session.Friends.FirstOrDefault(f => f.Id == assignedId)?.Name ?? "ខ្ញុំ";

            var moneyStr = BotText.FormatMinor(item.PriceMinor, session.Receipt.Currency);

            var text = $"{item.Name} ({moneyStr}) → {assignedName}";
            rows.Add(new[] { InlineKeyboardButton.WithCallbackData(text, $"sp_item:{session.Id}:{i}") });
        }

        rows.Add(new[] { InlineKeyboardButton.WithCallbackData("បញ្ជាក់ & បែងចែក", $"sp_done:{session.Id}") });

        var totalMoney = BotText.FormatMinor(session.Receipt.TotalAmountMinor, session.Receipt.Currency);

        var textMsg = $"<b>{BotText.Esc(session.Receipt.MerchantName)}</b>\nសរុប៖ {totalMoney}\n\nចុចលើទំនិញនីមួយៗ ដើម្បីកំណត់អ្នកចេញ៖";

        if (_sender.Client != null)
        {
            if (session.MessageId == 0)
            {
                var msg = await _sender.Client.SendMessage(
                    session.ChatId,
                    textMsg,
                    parseMode: Telegram.Bot.Types.Enums.ParseMode.Html,
                    replyMarkup: new InlineKeyboardMarkup(rows),
                    cancellationToken: ct);
                session.MessageId = msg.MessageId;
            }
            else
            {
                await _sender.Client.EditMessageText(
                    session.ChatId,
                    session.MessageId,
                    textMsg,
                    parseMode: Telegram.Bot.Types.Enums.ParseMode.Html,
                    replyMarkup: new InlineKeyboardMarkup(rows),
                    cancellationToken: ct);
            }
        }
    }

    private async Task HandleReceiptSplitCallbackAsync(ITelegramBotClient bot, CallbackQuery cq, string data, CancellationToken ct)
    {
        var parts = data.Split(':');
        var action = parts[0];
        var sessionId = parts[1];
        
        if (!_splitSessions.TryGetValue(sessionId, out var session))
        {
            await bot.AnswerCallbackQuery(cq.Id, "សម័យបានផុតកំណត់។ សូមផ្ញើរូបវិក្កយបត្រម្ដងទៀត។", cancellationToken: ct);
            return;
        }

        if (action == "sp_item")
        {
            var itemIndex = int.Parse(parts[2]);
            var item = session.Receipt.Items[itemIndex];

            var rows = new List<IEnumerable<InlineKeyboardButton>>();
            var friendsRow = new List<InlineKeyboardButton> { InlineKeyboardButton.WithCallbackData("🙋 ខ្ញុំ", $"sp_assign:{sessionId}:{itemIndex}:0") };

            foreach (var friend in session.Friends)
            {
                friendsRow.Add(InlineKeyboardButton.WithCallbackData($"👤 {friend.Name}", $"sp_assign:{sessionId}:{itemIndex}:{friend.Id}"));
                if (friendsRow.Count == 3)
                {
                    rows.Add(friendsRow);
                    friendsRow = new List<InlineKeyboardButton>();
                }
            }
            if (friendsRow.Any()) rows.Add(friendsRow);

            rows.Add(new[] { InlineKeyboardButton.WithCallbackData("⬅️ ត្រឡប់", $"sp_back:{sessionId}") });

            await bot.EditMessageText(
                session.ChatId,
                session.MessageId,
                $"តើអ្នកណាចេញ <b>{BotText.Esc(item.Name)}</b>?",
                parseMode: Telegram.Bot.Types.Enums.ParseMode.Html,
                replyMarkup: new InlineKeyboardMarkup(rows),
                cancellationToken: ct);

            await bot.AnswerCallbackQuery(cq.Id, cancellationToken: ct);
        }
        else if (action == "sp_assign")
        {
            var itemIndex = int.Parse(parts[2]);
            var personId = long.Parse(parts[3]);
            
            session.ItemAssignments[itemIndex] = personId;
            await SendReceiptSplitMenuAsync(session, ct);
            await bot.AnswerCallbackQuery(cq.Id, cancellationToken: ct);
        }
        else if (action == "sp_back")
        {
            await SendReceiptSplitMenuAsync(session, ct);
            await bot.AnswerCallbackQuery(cq.Id, cancellationToken: ct);
        }
        else if (action == "sp_done")
        {
            using var scope = _scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var txService = scope.ServiceProvider.GetRequiredService<ITransactionService>();
            var debtService = scope.ServiceProvider.GetRequiredService<IDebtService>();

            var userShareMinor = session.Receipt.TotalAmountMinor;
            var friendShares = new Dictionary<long, long>();

            for (int i = 0; i < session.Receipt.Items.Count; i++)
            {
                var assignedId = session.ItemAssignments.GetValueOrDefault(i, 0);
                if (assignedId != 0)
                {
                    var price = session.Receipt.Items[i].PriceMinor;
                    userShareMinor -= price;
                    
                    if (!friendShares.ContainsKey(assignedId))
                        friendShares[assignedId] = 0;
                    friendShares[assignedId] += price;
                }
            }

            var rate = session.Receipt.Currency == "USD" ? _options.UsdToKhrRate : 1m;
            
            // Create expense for User's share
            if (userShareMinor > 0)
            {
                var createdTx = await txService.CreateAsync(session.UserId, new CreateTransactionDto(
                    TransactionType.Expense,
                    userShareMinor,
                    session.Receipt.Currency,
                    session.CategoryId,
                    "Split: "+session.Receipt.MerchantName,
                    DateTime.UtcNow,
                    rate
                ));

                // Keep the receipt photo with the expense (compressed server-side).
                if (session.ImageBytes is not null)
                {
                    var imageService = scope.ServiceProvider.GetRequiredService<ITransactionImageService>();
                    await imageService.AttachAsync(session.UserId, createdTx.Id, session.ImageBytes, ct);
                }
            }

            // Create Debt for friends' shares
            var splitNote = "Split: "+session.Receipt.MerchantName;
            var friendNames = new List<string>();
            foreach (var kvp in friendShares)
            {
                if (kvp.Value > 0)
                {
                    var friend = session.Friends.FirstOrDefault(f => f.Id == kvp.Key);
                    if (friend != null)
                    {
                        friendNames.Add(friend.Name);
                        await debtService.CreateAsync(session.UserId, new CreateDebtDto(
                            friend.Id,
                            DebtDirection.Receivable,
                            kvp.Value,
                            session.Receipt.Currency,
                            DateTime.UtcNow.AddDays(7),
                            splitNote
                        ));
                    }
                }
            }

            _splitSessions.TryRemove(sessionId, out _);

            var userExpStr = BotText.FormatMinor(userShareMinor, session.Receipt.Currency);
            var msgText = $"បានកត់ត្រាការបែងចែក <b>{BotText.Esc(session.Receipt.MerchantName)}</b>!\n";
            msgText += $"ចំណាយរបស់អ្នក៖ {userExpStr}";
            if (friendNames.Any())
            {
                msgText += $"\n👥 បែងចែកជាមួយ៖ {BotText.Esc(string.Join(", ", friendNames))}";
            }

            await bot.EditMessageText(
                session.ChatId,
                session.MessageId,
                msgText,
                parseMode: Telegram.Bot.Types.Enums.ParseMode.Html,
                cancellationToken: ct);

            await bot.AnswerCallbackQuery(cq.Id, "រួចរាល់!", cancellationToken: ct);
        }
    }
}
