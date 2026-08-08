using System.Globalization;
using LuyKnhom.Api.Data;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Entities;
using Microsoft.EntityFrameworkCore;
using Telegram.Bot;
using Telegram.Bot.Types;
using Telegram.Bot.Types.ReplyMarkups;

namespace LuyKnhom.Api.Services.Bot;

public partial class TelegramBotHostedService
{
    // ---- Command handlers ------------------------------------------------

    private async Task<Message?> HandleStartAsync(long chatId, long fromId, string payload, CancellationToken ct)
    {
        payload = payload.Trim();
        if (payload.StartsWith("debt_", StringComparison.Ordinal))
        {
            var parts = payload[5..].Split('_', 2);
            if (parts.Length != 2 || !long.TryParse(parts[0], out var debtId) ||
                !_debtLinks.IsValid(debtId, parts[1]))
            {
                return _sender.Client is null ? null : await _sender.Client.SendMessage(
                    chatId, "តំណបំណុលនេះមិនត្រឹមត្រូវ។ សូមស្នើតំណថ្មីពីម្ចាស់បំណុល។",
                    cancellationToken: ct);
            }
            // The debtor just opened the owner's share link — remember their Telegram id
            // on the Person so future automated reminders DM them directly (auto-collect).
            await TryLinkDebtorAsync(debtId, fromId, ct);
            return await SendKhqrForDebtAsync(chatId, debtId, ct);
        }

        var welcome =
            "<b>លុយខ្ញុំ</b> — ជំនួយការហិរញ្ញវត្ថុរបស់អ្នក\n\n" +
            "កត់ត្រាចំណូលចំណាយបានយ៉ាងងាយ៖\n" +
            "• វាយសារធម្មតា — <i>កាហ្វេ ៥ពាន់</i> ឬ <i>ចាក់សាំង $5</i>\n" +
            "• ថតវិក្កយបត្រ — AI អានតម្លៃ + ប្រភេទឲ្យ\n" +
            "• ផ្ញើ PDF របាយការណ៍ធនាគារ — បញ្ចូលដោយស្វ័យប្រវត្តិ\n\n" +
            "ប៉ះប៊ូតុងខាងក្រោម ឬវាយ /help សម្រាប់បញ្ជីពាក្យបញ្ជា។";

        if (_sender.Client is null) return null;

        // Rich tappable menu: an "Open app" web-app button plus one-tap shortcuts to
        // the most common views, so users never have to memorise slash commands.
        try
        {
            return await _sender.Client.SendMessage(
                chatId: chatId,
                text: welcome,
                parseMode: Telegram.Bot.Types.Enums.ParseMode.Html,
                replyMarkup: MainMenuMarkup(),
                cancellationToken: ct
            );
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Start menu send failed; falling back to plain welcome.");
            return await _sender.Client.SendMessage(
                chatId: chatId,
                text: welcome,
                parseMode: Telegram.Bot.Types.Enums.ParseMode.Html,
                replyMarkup: new ReplyKeyboardRemove(),
                cancellationToken: ct
            );
        }
    }

    /// <summary>
    /// The inline "main menu": an Open-App button (web_app when the Mini App URL is
    /// configured, otherwise a deep link) plus one-tap shortcuts that fire the same
    /// handlers as the slash commands. Returned to /start and /help so the bot is
    /// fully navigable by tapping.
    /// </summary>
    private InlineKeyboardMarkup MainMenuMarkup()
    {
        var rows = new List<InlineKeyboardButton[]>();

        var miniAppUrl = _options.MiniAppUrl;
        if (!string.IsNullOrWhiteSpace(miniAppUrl))
        {
            var bustedUrl = miniAppUrl.Contains('?')
                ? $"{miniAppUrl}&tg_cb={DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}"
                : $"{miniAppUrl}?tg_cb={DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}";
            rows.Add(new[] { InlineKeyboardButton.WithWebApp("បើកកម្មវិធី លុយខ្ញុំ", new WebAppInfo { Url = bustedUrl }) });
        }
        else if (!string.IsNullOrWhiteSpace(_options.BotUsername))
        {
            rows.Add(new[] { InlineKeyboardButton.WithUrl("បើកកម្មវិធី លុយខ្ញុំ", $"https://t.me/{_options.BotUsername}?startapp") });
        }

        rows.Add(new[]
        {
            InlineKeyboardButton.WithCallbackData("កត់ត្រារហ័ស", "menu_quick"),
            InlineKeyboardButton.WithCallbackData("ថ្ងៃនេះ", "menu_today"),
        });
        rows.Add(new[]
        {
            InlineKeyboardButton.WithCallbackData("សមតុល្យ", "menu_balance"),
            InlineKeyboardButton.WithCallbackData("បំណុល", "menu_debts"),
        });
        rows.Add(new[]
        {
            InlineKeyboardButton.WithCallbackData("របាយការណ៍", "menu_report"),
            InlineKeyboardButton.WithCallbackData("ថវិកា", "menu_budget"),
        });
        rows.Add(new[]
        {
            InlineKeyboardButton.WithCallbackData("គោលដៅ", "menu_goals"),
            InlineKeyboardButton.WithCallbackData("ជំនួយ", "menu_help"),
        });
        return new InlineKeyboardMarkup(rows);
    }

    /// <summary>Inline main-menu taps (menu_balance, menu_report, …). Runs the same
    /// handlers as the slash commands so the whole bot is navigable by tapping.</summary>
    private async Task HandleMenuCallbackAsync(ITelegramBotClient bot, CallbackQuery cq, string action, CancellationToken ct)
    {
        try { await bot.AnswerCallbackQuery(cq.Id, cancellationToken: ct); } catch { /* expired tap */ }
        var chatId = cq.Message?.Chat.Id ?? cq.From.Id;
        var fromId = cq.From.Id;
        switch (action)
        {
            case "balance": await SendBalanceAsync(chatId, fromId, ct); break;
            case "report":  await SendReportAsync(chatId, fromId, ct); break;
            case "today":   await SendTodayAsync(chatId, fromId, ct); break;
            case "budget":  await SendBudgetAsync(chatId, fromId, ct); break;
            case "goals":   await SendGoalsAsync(chatId, fromId, ct); break;
            case "debts":   await SendDebtsAsync(chatId, fromId, ct); break;
            case "quick":   await SendQuickPresetsAsync(chatId, fromId, ct); break;
            case "help":    await SendHelpAsync(chatId, ct); break;
            case "ask":
                if (_sender.Client is not null)
                    await _sender.Client.SendMessage(chatId,
                        "សួរ AI៖ វាយ «/ask» បន្តដោយសំណួររបស់អ្នក ឧ. «/ask ខែនេះខ្ញុំចាយប៉ុន្មាន?»",
                        cancellationToken: ct);
                break;
        }
    }

    /// <summary>
    /// Links a debtor's Telegram id onto the Person the first time they open the
    /// owner's "debt_{id}" share link, so the daily reminder job can DM them directly.
    /// Never overwrites an existing link and never links the owner to their own contact.
    /// </summary>
    private async Task TryLinkDebtorAsync(long debtId, long openerTelegramId, CancellationToken ct)
    {
        try
        {
            using var scope = _scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var debt = await db.Debts
                .Include(d => d.Person)
                .Include(d => d.User)
                .FirstOrDefaultAsync(d => d.Id == debtId, ct);
            if (debt is null) return;
            if (debt.User.TelegramUserId == openerTelegramId) return;   // opener is the owner
            if (debt.Person.TelegramUserId is not null) return;         // already linked

            debt.Person.TelegramUserId = openerTelegramId;
            await db.SaveChangesAsync(ct);
            _log.LogInformation("Linked debtor person {PersonId} to telegram {Tg} via debt {DebtId} deep link",
                debt.Person.Id, openerTelegramId, debtId);
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Auto-link debtor failed for debt {DebtId}", debtId);
        }
    }

    /// <summary>One-tap presets: the user's frequent expenses as instant-log buttons.
    /// Saved presets win; otherwise derived from their last 30 days of habits.</summary>
    private async Task<Message?> SendQuickPresetsAsync(long chatId, long telegramUserId, CancellationToken ct)
    {
        if (_sender.Client is null) return null;
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var prefsService = scope.ServiceProvider.GetRequiredService<IUserPreferenceService>();

        var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == telegramUserId, ct);
        if (user is null)
            return await _sender.Client.SendMessage(chatId, "សូមបើកកម្មវិធី លុយខ្ញុំ ម្ដងសិន ដើម្បីភ្ជាប់គណនី។", cancellationToken: ct);

        var presets = await prefsService.GetPresetsAsync(user.Id);
        var rows = new List<InlineKeyboardButton[]>();
        for (var i = 0; i < presets.Count; i += 2)
        {
            var row = new List<InlineKeyboardButton>
            {
                InlineKeyboardButton.WithCallbackData(
                    $"{presets[i].Label} · {BotText.FormatMinor(presets[i].AmountMinor, presets[i].Currency)}", $"preset_{i}"),
            };
            if (i + 1 < presets.Count)
                row.Add(InlineKeyboardButton.WithCallbackData(
                    $"{presets[i + 1].Label} · {BotText.FormatMinor(presets[i + 1].AmountMinor, presets[i + 1].Currency)}", $"preset_{i + 1}"));
            rows.Add(row.ToArray());
        }

        return await _sender.Client.SendMessage(chatId,
            "កត់ត្រារហ័ស — ចុចមួយដង កត់ត្រាភ្លាម៖\n(កែប្រែប៊ូតុងទាំងនេះក្នុងកម្មវិធី ➜ ការកំណត់)",
            replyMarkup: new InlineKeyboardMarkup(rows), cancellationToken: ct);
    }

    /// <summary>Savings-goal progress (reuses <see cref="IGoalService"/>).</summary>
    private async Task<Message?> SendGoalsAsync(long chatId, long telegramUserId, CancellationToken ct)
    {
        if (_sender.Client is null) return null;
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var goalService = scope.ServiceProvider.GetRequiredService<IGoalService>();

        var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == telegramUserId, ct);
        if (user is null)
            return await _sender.Client.SendMessage(chatId, "សូមបើកកម្មវិធី លុយខ្ញុំ ម្ដងសិន ដើម្បីភ្ជាប់គណនី។", cancellationToken: ct);

        var goals = await goalService.ListAsync(user.Id);
        if (goals.Count == 0)
            return await SendTextWithAppButtonAsync(chatId, "អ្នកមិនទាន់មានគោលដៅសន្សំទេ។ បង្កើតក្នុងកម្មវិធី ឬនិយាយ ឧ. «ចង់សន្សំទិញឡាន ៥០០ដុល្លារ»។", ct);

        var lines = new List<string> { "គោលដៅសន្សំរបស់អ្នក៖" };
        foreach (var g in goals)
        {
            var pct = g.TargetAmountMinor > 0
                ? (int)Math.Min(100, Math.Round(100m * g.CurrentAmountMinor / g.TargetAmountMinor))
                : 0;
            lines.Add($"\n<b>{BotText.Esc(g.Title)}</b> — {pct}%");
            lines.Add($"{BotText.FormatMinor(g.CurrentAmountMinor, g.Currency)} / {BotText.FormatMinor(g.TargetAmountMinor, g.Currency)}");
            lines.Add(ProgressBar(pct));
        }
        return await SendHtmlWithAppButtonAsync(chatId, string.Join('\n', lines), ct);
    }

    /// <summary>This month's budget status per category (mirrors BudgetsController + DailyDigest math).</summary>
    private async Task<Message?> SendBudgetAsync(long chatId, long telegramUserId, CancellationToken ct)
    {
        if (_sender.Client is null) return null;
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == telegramUserId, ct);
        if (user is null)
            return await _sender.Client.SendMessage(chatId, "សូមបើកកម្មវិធី លុយខ្ញុំ ម្ដងសិន ដើម្បីភ្ជាប់គណនី។", cancellationToken: ct);

        var now = FinanceCalendar.ToLocal(DateTime.UtcNow);
        var (monthStart, nextMonth) = FinanceCalendar.MonthRangeUtc(now.Year, now.Month);

        var budgets = await db.Budgets
            .Include(b => b.Category)
            .Where(b => b.UserId == user.Id && b.Month == monthStart)
            .ToListAsync(ct);

        if (budgets.Count == 0)
            return await SendTextWithAppButtonAsync(chatId, "អ្នកមិនទាន់កំណត់ថវិកាខែនេះទេ។ កំណត់ក្នុងកម្មវិធី ដើម្បីឲ្យ AI ជួយតាមដាន។", ct);

        var lines = new List<string> { $"ថវិកាខែ {now:yyyy-MM}៖" };
        foreach (var b in budgets)
        {
            var spent = await db.Transactions
                .Where(t => t.UserId == user.Id && t.CategoryId == b.CategoryId && t.Type == TransactionType.Expense
                    && t.Currency == b.Currency && t.OccurredAt >= monthStart && t.OccurredAt < nextMonth)
                .SumAsync(t => (long?)t.AmountMinor, ct) ?? 0;

            var remaining = b.AmountMinor - spent;
            var icon = remaining >= 0 ? "✅" : "⚠️";
            var pct = b.AmountMinor > 0 ? (int)Math.Round(100m * spent / b.AmountMinor) : 0;
            lines.Add($"\n{icon} <b>{BotText.Esc(b.Category?.NameKh ?? "ផ្សេងៗ")}</b> — {pct}%");
            lines.Add($"ចាយ {BotText.FormatMinor(spent, b.Currency)} / {BotText.FormatMinor(b.AmountMinor, b.Currency)}");
            lines.Add(remaining >= 0
                ? $"នៅសល់ {BotText.FormatMinor(remaining, b.Currency)}"
                : $"លើស {BotText.FormatMinor(-remaining, b.Currency)}");
        }
        return await SendHtmlWithAppButtonAsync(chatId, string.Join('\n', lines), ct);
    }

    /// <summary>Free-form Khmer/English Q&amp;A over the user's finance data (reuses <see cref="IAiService"/>).</summary>
    private async Task<Message?> SendAskAsync(long chatId, long telegramUserId, string question, CancellationToken ct)
    {
        if (_sender.Client is null) return null;
        question = question.Trim();
        if (string.IsNullOrWhiteSpace(question))
            return await _sender.Client.SendMessage(chatId, "សួរខ្ញុំអំពីលុយរបស់អ្នក ឧ. /ask ខែនេះខ្ញុំចាយប៉ុន្មាន?", cancellationToken: ct);

        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var ai = scope.ServiceProvider.GetRequiredService<IAiService>();
        var stats = scope.ServiceProvider.GetRequiredService<IFinanceStatsService>();

        if (!ai.IsEnabled)
            return await _sender.Client.SendMessage(chatId, "មុខងារ AI មិនទាន់ត្រូវបានកំណត់ទេ។", cancellationToken: ct);

        var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == telegramUserId, ct);
        if (user is null)
            return await _sender.Client.SendMessage(chatId, "សូមបើកកម្មវិធី លុយខ្ញុំ ម្ដងសិន ដើម្បីភ្ជាប់គណនី។", cancellationToken: ct);

        await _sender.Client.SendChatAction(chatId, Telegram.Bot.Types.Enums.ChatAction.Typing, cancellationToken: ct);
        var statsJson = await stats.BuildStatsJsonAsync(user.Id, ct);
        var answer = await ai.AnswerQuestionAsync(question, statsJson, ct);

        return await _sender.Client.SendMessage(chatId,
            string.IsNullOrWhiteSpace(answer) ? "សុំទោស ខ្ញុំមិនអាចឆ្លើយសំណួរនេះបានទេ។" : answer,
            cancellationToken: ct);
    }

    /// <summary>A 10-segment progress bar for goal/budget percentages.</summary>
    private static string ProgressBar(int pct)
    {
        var filled = Math.Clamp(pct, 0, 100) / 10;
        return new string('▰', filled) + new string('▱', 10 - filled);
    }

    private async Task<Message?> SendHelpAsync(long chatId, CancellationToken ct)
    {
        var help =
            "ពាក្យបញ្ជា៖\n" +
            "/quick — កត់ត្រារហ័ស ១ប៊ូតុង\n" +
            "/scan — ស្កែនវិក្កយបត្រ (AI អានតម្លៃ + ប្រភេទ)\n" +
            "/app — បើកកម្មវិធី លុយខ្ញុំ\n" +
            "/balance — សមតុល្យខែនេះ\n" +
            "/report — របាយការណ៍ហិរញ្ញវត្ថុ (ទ្រព្យសុទ្ធ · AR/AP · P&L)\n" +
            "/today — ប្រតិបត្តិការថ្ងៃនេះ\n" +
            "/budget — ថវិកាខែនេះ\n" +
            "/goals — គោលដៅសន្សំ\n" +
            "/debts — បំណុលគេជំពាក់ខ្ញុំ (រំលឹក · KHQR · សងហើយ)\n" +
            "/collect — រំលឹកអ្នកជំពាក់ហួសកំណត់ទាំងអស់ម្ដង\n" +
            "/ask <សំណួរ> — សួរ AI អំពីលុយរបស់អ្នក\n" +
            "/export — ទាញយកទិន្នន័យ (CSV)\n" +
            "/help — ជំនួយនេះ\n\n" +
            "កត់ត្រារហ័ស (ផ្ញើសារធម្មតា)៖\n" +
            "• \"អាហារ 6500\" — ចំណាយ\n" +
            "• \"+50000 ប្រាក់ខែ\" — ចំណូល (+ ពីមុខ)\n" +
            "• \"$3.50 lunch\" — ដុល្លារ ($)\n" +
            "• និយាយធម្មតា (ខ្មែរ/English) AI យល់ ឧ. \"spent 20 bucks on lunch\"\n" +
            "• ផ្ញើរូបវិក្កយបត្រ ➜ AI អានតម្លៃ + ជ្រើសប្រភេទឲ្យស្វ័យប្រវត្តិ\n" +
            "• ផ្ញើរូបទំនិញដែលបានរក្សាទុក ➜ កត់ត្រាតាមតម្លៃកំណត់ភ្លាម\n" +
            "បន្ទាប់មកអាចចុច មិនយក ដើម្បីលុបវិញ។";
        if (_sender.Client is null) return null;
        return await _sender.Client.SendMessage(chatId, help,
            parseMode: Telegram.Bot.Types.Enums.ParseMode.None,
            replyMarkup: MainMenuMarkup(), cancellationToken: ct);
    }

    private async Task<Message?> SendAppAsync(long chatId, CancellationToken ct)
    {
        return await SendTextWithAppButtonAsync(chatId, "ចុចខាងក្រោមដើម្បីបើកកម្មវិធី លុយខ្ញុំ៖", ct);
    }

    /// <summary>/scan — receipts are scanned by just sending a photo; this teaches that.</summary>
    private async Task<Message?> SendScanHintAsync(long chatId, CancellationToken ct)
    {
        return await SendTextWithAppButtonAsync(chatId,
            "ស្កែនវិក្កយបត្រ៖ គ្រាន់តែផ្ញើរូបថតវិក្កយបត្រមកខ្ញុំក្នុងជជែកនេះ។\n" +
            "AI នឹងអានតម្លៃ រូបិយប័ណ្ណ និងជ្រើសប្រភេទចំណាយឲ្យស្វ័យប្រវត្តិ " +
            "ហើយរូបភាពត្រូវបានបង្រួម និងរក្សាទុកជាមួយប្រតិបត្តិការ។\n" +
            "បានរក្សាទុកទំនិញក្នុងកម្មវិធីហើយ? ផ្ញើរូបទំនិញនោះមក — ខ្ញុំកត់ត្រាតាមតម្លៃកំណត់ភ្លាម។\n" +
            "ឬបើកកម្មវិធី រួចចូល «ស្កែនវិក្កយបត្រ»៖", ct);
    }

    private async Task<Message?> SendBalanceAsync(long chatId, long telegramUserId, CancellationToken ct)
    {
        if (_sender.Client is null) return null;
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == telegramUserId, ct);
        if (user is null)
        {
            return await _sender.Client.SendMessage(chatId, "សូមបើកកម្មវិធី លុយខ្ញុំ ម្ដងសិន ដើម្បីភ្ជាប់គណនី។", cancellationToken: ct);
        }

        var now = FinanceCalendar.ToLocal(DateTime.UtcNow);
        var (monthStart, nextMonth) = FinanceCalendar.MonthRangeUtc(now.Year, now.Month);

        var rows = await db.Transactions
            .Where(t => t.UserId == user.Id && !t.IsTransfer
                && t.OccurredAt >= monthStart && t.OccurredAt < nextMonth)
            .GroupBy(t => new { t.Currency, t.Type })
            .Select(g => new { g.Key.Currency, g.Key.Type, Sum = g.Sum(t => t.AmountMinor) })
            .ToListAsync(ct);

        if (rows.Count == 0)
        {
            return await _sender.Client.SendMessage(chatId, $"ខែ {now:yyyy-MM}: គ្មានប្រតិបត្តិការនៅឡើយទេ។", cancellationToken: ct);
        }

        var lines = new List<string> { $"<b>សមតុល្យខែ {now:yyyy-MM}</b>" };
        foreach (var cur in rows.Select(r => r.Currency).Distinct())
        {
            var inc = rows.FirstOrDefault(r => r.Currency == cur && r.Type == TransactionType.Income)?.Sum ?? 0;
            var exp = rows.FirstOrDefault(r => r.Currency == cur && r.Type == TransactionType.Expense)?.Sum ?? 0;
            lines.Add($"\n<b>{(cur == "USD" ? "ដុល្លារ (USD)" : "រៀល (KHR)")}</b>");
            lines.Add($"ចំណូល៖ {FormatMinor(inc, cur)}");
            lines.Add($"ចំណាយ៖ {FormatMinor(exp, cur)}");
            lines.Add($"សមតុល្យ៖ {FormatMinor(inc - exp, cur)}");
        }
        return await SendHtmlWithAppButtonAsync(chatId, string.Join('\n', lines), ct);
    }

    /// <summary>Accountant-style snapshot: net worth (cash + AR − AP), receivables/payables with overdue, and this month's P&amp;L — per currency.</summary>
    private async Task<Message?> SendReportAsync(long chatId, long telegramUserId, CancellationToken ct)
    {
        if (_sender.Client is null) return null;
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == telegramUserId, ct);
        if (user is null)
            return await _sender.Client.SendMessage(chatId, "សូមបើកកម្មវិធី លុយខ្ញុំ ម្ដងសិន ដើម្បីភ្ជាប់គណនី។", cancellationToken: ct);

        var now = FinanceCalendar.ToLocal(DateTime.UtcNow);
        var (monthStart, _) = FinanceCalendar.MonthRangeUtc(now.Year, now.Month);

        var txs = await db.Transactions.Where(t => t.UserId == user.Id)
            .Select(t => new { t.Type, t.Currency, t.AmountMinor, t.OccurredAt, t.IsTransfer }).ToListAsync(ct);
        var debts = await db.Debts.Include(d => d.Payments)
            .Where(d => d.UserId == user.Id && d.Status != DebtStatus.Cancelled).ToListAsync(ct);

        var currencies = new SortedSet<string>(StringComparer.Ordinal);
        foreach (var t in txs) currencies.Add(t.Currency);
        foreach (var d in debts) currencies.Add(d.Currency);
        if (currencies.Count == 0) currencies.Add("KHR");

        var lines = new List<string> { $"<b>របាយការណ៍ហិរញ្ញវត្ថុ · {now:yyyy-MM-dd}</b>" };
        foreach (var cur in currencies)
        {
            var income = txs.Where(t => t.Currency == cur && t.Type == TransactionType.Income).Sum(t => t.AmountMinor);
            var expense = txs.Where(t => t.Currency == cur && t.Type == TransactionType.Expense).Sum(t => t.AmountMinor);
            var monthInc = txs.Where(t => t.Currency == cur && !t.IsTransfer && t.Type == TransactionType.Income && t.OccurredAt >= monthStart).Sum(t => t.AmountMinor);
            var monthExp = txs.Where(t => t.Currency == cur && !t.IsTransfer && t.Type == TransactionType.Expense && t.OccurredAt >= monthStart).Sum(t => t.AmountMinor);
            var cash = income - expense;

            long receivable = 0, payable = 0, arOverdue = 0, apOverdue = 0;
            foreach (var d in debts.Where(d => d.Currency == cur))
            {
                var approved = d.Payments.Where(p => p.VerificationStatus == PaymentVerificationStatus.Approved).Sum(p => p.AmountMinor);
                var remaining = Math.Max(0, d.PrincipalMinor - approved);
                if (remaining <= 0 || d.Status == DebtStatus.Paid) continue;
                var overdue = d.DueDate is { } due && due.Date < now.Date;
                if (d.Direction == DebtDirection.Receivable) { receivable += remaining; if (overdue) arOverdue += remaining; }
                else { payable += remaining; if (overdue) apOverdue += remaining; }
            }

            lines.Add($"\n<b>{(cur == "USD" ? "ដុល្លារ (USD)" : "រៀល (KHR)")}</b>");
            lines.Add($"ទ្រព្យសម្បត្តិសុទ្ធ៖ {FormatMinor(cash + receivable - payable, cur)}");
            lines.Add($"សាច់ប្រាក់៖ {FormatMinor(cash, cur)}");
            lines.Add($"គេជំពាក់ខ្ញុំ៖ {FormatMinor(receivable, cur)}" + (arOverdue > 0 ? $" (ហួសកំណត់ {FormatMinor(arOverdue, cur)})" : ""));
            lines.Add($"ខ្ញុំជំពាក់គេ៖ {FormatMinor(payable, cur)}" + (apOverdue > 0 ? $" (ហួសកំណត់ {FormatMinor(apOverdue, cur)})" : ""));
            lines.Add($"ខែនេះ៖ ចំណូល {FormatMinor(monthInc, cur)} · ចំណាយ {FormatMinor(monthExp, cur)} · សុទ្ធ {FormatMinor(monthInc - monthExp, cur)}");
        }

        return await SendHtmlWithAppButtonAsync(chatId, string.Join('\n', lines), ct);
    }

    private async Task<Message?> SendTodayAsync(long chatId, long telegramUserId, CancellationToken ct)
    {
        if (_sender.Client is null) return null;
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == telegramUserId, ct);
        if (user is null)
        {
            return await _sender.Client.SendMessage(chatId, "សូមបើកកម្មវិធី លុយខ្ញុំ ម្ដងសិន ដើម្បីភ្ជាប់គណនី។", cancellationToken: ct);
        }

        var (dayStart, dayEnd) = FinanceCalendar.DayRangeUtc(DateTime.UtcNow);

        var txs = await db.Transactions
            .Include(t => t.Category)
            .Where(t => t.UserId == user.Id && t.OccurredAt >= dayStart && t.OccurredAt < dayEnd)
            .OrderByDescending(t => t.OccurredAt)
            .Take(10)
            .ToListAsync(ct);

        if (txs.Count == 0)
        {
            return await _sender.Client.SendMessage(chatId, "ថ្ងៃនេះ: គ្មានប្រតិបត្តិការនៅឡើយទេ។", cancellationToken: ct);
        }

        var lines = new List<string> { $"ប្រតិបត្តិការថ្ងៃនេះ ({txs.Count}):" };
        foreach (var t in txs)
        {
            var sign = t.Type == TransactionType.Income ? "+" : "−";
            var name = t.Category?.NameKh ?? (t.Type == TransactionType.Income ? "ចំណូល" : "ចំណាយ");
            var note = string.IsNullOrWhiteSpace(t.Note) ? "" : $" — {t.Note}";
            lines.Add($"{sign}{FormatMinor(t.AmountMinor, t.Currency)} · {name}{note}");
        }
        return await SendTextWithAppButtonAsync(chatId, string.Join('\n', lines), ct);
    }

    /// <summary>Lists open receivables with inline Remind · KHQR · Settle buttons.</summary>
    private async Task SendDebtsAsync(long chatId, long telegramUserId, CancellationToken ct)
    {
        if (_sender.Client is null) return;
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var debtService = scope.ServiceProvider.GetRequiredService<IDebtService>();

        var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == telegramUserId, ct);
        if (user is null)
        {
            await _sender.Client.SendMessage(chatId, "សូមបើកកម្មវិធី លុយខ្ញុំ ម្ដងសិន ដើម្បីភ្ជាប់គណនី។", cancellationToken: ct);
            return;
        }

        var debts = await debtService.ListAsync(user.Id, DebtDirection.Receivable, null);
        var open = debts.Where(d => d.Status != DebtStatus.Paid && d.Remaining.AmountMinor > 0).Take(10).ToList();

        if (open.Count == 0)
        {
            await _sender.Client.SendMessage(chatId, "គ្មានបំណុលត្រូវទារទេ។", cancellationToken: ct);
            return;
        }

        var totals = open.GroupBy(d => d.Remaining.Currency)
            .Select(g => FormatMinor(g.Sum(d => d.Remaining.AmountMinor), g.Key));
        await _sender.Client.SendMessage(chatId, $"គេជំពាក់អ្នកសរុប៖ {string.Join(" · ", totals)}", cancellationToken: ct);

        foreach (var d in open)
        {
            var due = d.DueDate is { } dd ? $"\nផុតកំណត់៖ {dd:yyyy-MM-dd}" : "";
            var text = $"{d.PersonName} ជំពាក់ {FormatMinor(d.Remaining.AmountMinor, d.Remaining.Currency)}{due}";
            var kb = new InlineKeyboardMarkup(new[]
            {
                new[]
                {
                    InlineKeyboardButton.WithCallbackData("រំលឹក", $"debt_remind_{d.Id}"),
                    InlineKeyboardButton.WithCallbackData("KHQR", $"debt_khqr_{d.Id}"),
                    InlineKeyboardButton.WithCallbackData("សងហើយ", $"debt_settle_{d.Id}"),
                }
            });
            await _sender.Client.SendMessage(chatId, text, replyMarkup: kb, cancellationToken: ct);
        }
    }

    /// <summary>Reminds every overdue receivable at once: DMs linked debtors, lists share links for the rest.</summary>
    private async Task SendCollectAsync(long chatId, long telegramUserId, CancellationToken ct)
    {
        if (_sender.Client is null) return;
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var debtService = scope.ServiceProvider.GetRequiredService<IDebtService>();
        var reminder = scope.ServiceProvider.GetRequiredService<Services.Bot.IDebtReminderService>();

        var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == telegramUserId, ct);
        if (user is null)
        {
            await _sender.Client.SendMessage(chatId, "សូមបើកកម្មវិធី លុយខ្ញុំ ម្ដងសិន ដើម្បីភ្ជាប់គណនី។", cancellationToken: ct);
            return;
        }

        var now = DateTime.UtcNow;
        var debts = await debtService.ListAsync(user.Id, DebtDirection.Receivable, null);
        var unpaid = debts.Where(d => d.Status != DebtStatus.Paid && d.Remaining.AmountMinor > 0).ToList();
        if (unpaid.Count == 0)
        {
            await _sender.Client.SendMessage(chatId, "គ្មានបំណុលដែលត្រូវទារទេ។", cancellationToken: ct);
            return;
        }

        var dmCount = 0;
        var shareLines = new List<string>();
        foreach (var d in unpaid)
        {
            try
            {
                var r = await reminder.RemindAsync(user.Id, d.Id, manual: true);
                if (r.Channel == Services.Bot.ReminderChannel.DebtorTelegram) dmCount++;
                else if (r.Channel == Services.Bot.ReminderChannel.OwnerShare && !string.IsNullOrWhiteSpace(r.ShareUrl))
                    shareLines.Add($"• {d.PersonName} ({FormatMinor(d.Remaining.AmountMinor, d.Remaining.Currency)})៖ {r.ShareUrl}");
                
                // Add a small delay to avoid Telegram flood limits
                await Task.Delay(1000, ct);
            }
            catch (Exception ex) { _log.LogWarning(ex, "Collect reminder failed for debt {DebtId}", d.Id); }
        }

        var lines = new List<string>
        {
            $"បានដំណើរការបំណុលសរុប {unpaid.Count} ករណី៖",
            $"• ផ្ញើរំលឹកដោយផ្ទាល់ទៅ {dmCount} នាក់",
        };
        if (shareLines.Count > 0)
        {
            lines.Add($"• មិនទាន់ភ្ជាប់ {shareLines.Count} នាក់ — ផ្ញើតំណខាងក្រោមដោយខ្លួនឯង៖");
            lines.AddRange(shareLines);
        }
        await _sender.Client.SendMessage(chatId, string.Join("\n", lines), cancellationToken: ct);
    }

    private async Task<Message?> SendExportAsync(long chatId, long telegramUserId, CancellationToken ct)
    {
        if (_sender.Client is null) return null;
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == telegramUserId, ct);
        if (user is null) return await _sender.Client.SendMessage(chatId, "សូមបើកកម្មវិធី លុយខ្ញុំ ម្ដងសិន ដើម្បីភ្ជាប់គណនី។", cancellationToken: ct);

        var now = FinanceCalendar.ToLocal(DateTime.UtcNow);
        var (monthStart, _) = FinanceCalendar.MonthRangeUtc(now.Year, now.Month);
        
        var txs = await db.Transactions
            .Include(t => t.Category)
            .Where(t => t.UserId == user.Id && t.OccurredAt >= monthStart)
            .OrderBy(t => t.OccurredAt)
            .ToListAsync(ct);

        if (txs.Count == 0) return await _sender.Client.SendMessage(chatId, $"ខែ {now:yyyy-MM} មិនមានប្រតិបត្តិការសម្រាប់ Export ទេ។", cancellationToken: ct);

        var sb = new System.Text.StringBuilder();
        sb.AppendLine("Date,Type,Category,Amount,Currency,Note");
        foreach (var t in txs)
        {
            var date = t.OccurredAt.ToString("yyyy-MM-dd HH:mm");
            var type = t.Type == TransactionType.Income ? "Income" : "Expense";
            var cat = $"\"{t.Category?.NameKh ?? ""}\"";
            var amount = t.Currency == "USD" ? (t.AmountMinor / 100m).ToString(CultureInfo.InvariantCulture) : t.AmountMinor.ToString();
            var note = $"\"{t.Note?.Replace("\"", "\"\"") ?? ""}\"";
            sb.AppendLine($"{date},{type},{cat},{amount},{t.Currency},{note}");
        }

        var bytes = System.Text.Encoding.UTF8.GetBytes(sb.ToString());
        using var ms = new MemoryStream(bytes);
        
        return await _sender.Client.SendDocument(
            chatId: chatId,
            document: Telegram.Bot.Types.InputFile.FromStream(ms, $"LuyKnhom_{now:yyyy-MM}.csv"),
            caption: $"ទិន្នន័យខែ {now:yyyy-MM} របស់អ្នករួចរាល់ហើយ។",
            cancellationToken: ct
        );
    }

    private async Task<Message?> SendKhqrForDebtAsync(long chatId, long debtId, CancellationToken ct)
    {
        if (_sender.Client is null) return null;
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var khqr = scope.ServiceProvider.GetRequiredService<IKhqrService>();
        var cardRenderer = scope.ServiceProvider.GetRequiredService<IKhqrCardRenderer>();

        var debt = await db.Debts.Include(d => d.Person)
            .FirstOrDefaultAsync(d => d.Id == debtId, ct);
        if (debt is null)
        {
            return await _sender.Client.SendMessage(chatId, "រកមិនឃើញបំណុលនេះទេ។", cancellationToken: ct);
        }

        try
        {
            var result = await khqr.GenerateForDebtAsync(debt.UserId, debt.Id);
            var owner = await db.Users.FindAsync(new object[] { debt.UserId }, ct);
            var card = RenderKhqrCardOrQr(cardRenderer, OwnerName(owner), result);
            using var ms = new MemoryStream(card);
            return await _sender.Client.SendPhoto(chatId, Telegram.Bot.Types.InputFile.FromStream(ms, "khqr.png"),
                $"សូមជួយសង {FormatMinor(result.Amount.AmountMinor, result.Amount.Currency)} តាម KHQR។", cancellationToken: ct);
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "KHQR for /start debt failed");
            return await _sender.Client.SendMessage(chatId,
                "មិនអាចបង្កើត KHQR បានទេ (ម្ចាស់បំណុលមិនទាន់កំណត់គណនី Bakong)។", cancellationToken: ct);
        }
    }

    /// <summary>Merchant/payee name shown on the KHQR card — the debt owner (collector).</summary>
    private static string OwnerName(LuyKnhom.Api.Entities.User? owner)
        => string.IsNullOrWhiteSpace(owner?.DisplayName) ? "លុយខ្ញុំ" : owner!.DisplayName;

    /// <summary>
    /// Render the branded KHQR card for a generated invoice, falling back to the bare
    /// QR PNG if card rendering fails for any reason — the bot must always send something.
    /// </summary>
    private byte[] RenderKhqrCardOrQr(IKhqrCardRenderer renderer, string merchantName, KhqrResultDto result)
    {
        var qr = Convert.FromBase64String(result.PngBase64);
        try
        {
            var symbol = result.Amount.Currency == "USD" ? "$" : "៛";
            var amountText = FormatMinor(result.Amount.AmountMinor, result.Amount.Currency);
            return renderer.Render(merchantName, amountText, symbol, qr);
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "KHQR card render failed — sending bare QR");
            return qr;
        }
    }

}
