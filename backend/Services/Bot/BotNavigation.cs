using Telegram.Bot.Types;
using Telegram.Bot.Types.ReplyMarkups;

namespace LuyKnhom.Api.Services.Bot;

/// <summary>Single source of truth for the bot's visible commands and tap navigation.</summary>
public static class BotNavigation
{
    public static BotCommand[] VisibleCommands() =>
    [
        new() { Command = "start", Description = "បើកម៉ឺនុយសំខាន់" },
        new() { Command = "quick", Description = "កត់ត្រារហ័ស ១ប៊ូតុង" },
        new() { Command = "today", Description = "ប្រតិបត្តិការថ្ងៃនេះ" },
        new() { Command = "balance", Description = "មើលសមតុល្យ" },
        new() { Command = "debts", Description = "មើល និងទារបំណុល" },
        new() { Command = "undo", Description = "មិនយកប្រតិបត្តិការចុងក្រោយ" },
        new() { Command = "help", Description = "របៀបប្រើប្រាស់" },
    ];

    public static InlineKeyboardMarkup MainMenu(
        string? miniAppUrl,
        string? botUsername,
        long cacheBuster)
    {
        var rows = new List<InlineKeyboardButton[]>();
        AddOpenAppRow(rows, miniAppUrl, botUsername, cacheBuster);
        rows.Add(
        [
            InlineKeyboardButton.WithCallbackData("➕ កត់ត្រារហ័ស", "menu_quick"),
            InlineKeyboardButton.WithCallbackData("📅 ថ្ងៃនេះ", "menu_today"),
        ]);
        rows.Add(
        [
            InlineKeyboardButton.WithCallbackData("💰 សមតុល្យ", "menu_balance"),
            InlineKeyboardButton.WithCallbackData("🤝 បំណុល", "menu_debts"),
        ]);
        rows.Add([InlineKeyboardButton.WithCallbackData("ឧបករណ៍ផ្សេងទៀត  ›", "menu_more")]);
        return new InlineKeyboardMarkup(rows);
    }

    public static InlineKeyboardMarkup MoreMenu() => new(
    [
        new[]
        {
            InlineKeyboardButton.WithCallbackData("📊 របាយការណ៍", "menu_report"),
            InlineKeyboardButton.WithCallbackData("🧾 ថវិកា", "menu_budget"),
        },
        new[]
        {
            InlineKeyboardButton.WithCallbackData("🎯 គោលដៅ", "menu_goals"),
            InlineKeyboardButton.WithCallbackData("⬇️ នាំចេញ CSV", "menu_export"),
        },
        new[]
        {
            InlineKeyboardButton.WithCallbackData("✨ សួរ AI", "menu_ask"),
            InlineKeyboardButton.WithCallbackData("❓ ជំនួយ", "menu_help"),
        },
        new[] { InlineKeyboardButton.WithCallbackData("‹ ត្រឡប់", "menu_home") },
    ]);

    public static InlineKeyboardMarkup? OpenAppMenu(
        string? miniAppUrl,
        string? botUsername,
        long cacheBuster)
    {
        var rows = new List<InlineKeyboardButton[]>();
        AddOpenAppRow(rows, miniAppUrl, botUsername, cacheBuster);
        return rows.Count == 0 ? null : new InlineKeyboardMarkup(rows);
    }

    private static void AddOpenAppRow(
        List<InlineKeyboardButton[]> rows,
        string? miniAppUrl,
        string? botUsername,
        long cacheBuster)
    {
        if (!string.IsNullOrWhiteSpace(miniAppUrl))
        {
            var url = miniAppUrl.Trim();
            var separator = url.Contains('?') ? '&' : '?';
            rows.Add(
            [
                InlineKeyboardButton.WithWebApp(
                    "📱 បើកកម្មវិធី លុយខ្ញុំ",
                    new WebAppInfo { Url = $"{url}{separator}tg_cb={cacheBuster}" }),
            ]);
            return;
        }

        if (!string.IsNullOrWhiteSpace(botUsername))
        {
            var username = botUsername.Trim().TrimStart('@');
            rows.Add(
            [
                InlineKeyboardButton.WithUrl(
                    "📱 បើកកម្មវិធី លុយខ្ញុំ",
                    $"https://t.me/{username}?startapp"),
            ]);
        }
    }
}
