using LuyKnhom.Api.Services.Bot;
using Telegram.Bot.Types.ReplyMarkups;

namespace LuyKnhom.Tests;

public class BotNavigationTests
{
    [Fact]
    public void Visible_command_menu_contains_only_everyday_actions()
    {
        var commands = BotNavigation.VisibleCommands();
        var names = commands.Select(command => command.Command).ToArray();

        Assert.Equal(
            ["start", "quick", "today", "balance", "debts", "undo", "help"],
            names);
        Assert.Equal(names.Length, names.Distinct(StringComparer.Ordinal).Count());
        Assert.DoesNotContain("settings", names);
        Assert.DoesNotContain("report", names);
    }

    [Fact]
    public void Main_menu_keeps_advanced_tools_behind_one_more_button()
    {
        var menu = BotNavigation.MainMenu("https://example.com/app", "@luyknhombot", 1234);
        var rows = menu.InlineKeyboard.Select(row => row.ToArray()).ToArray();
        var callbacks = rows.SelectMany(row => row)
            .Select(button => button.CallbackData)
            .Where(value => value is not null)
            .Select(value => value!)
            .ToArray();

        Assert.Equal(4, rows.Length);
        Assert.Equal(
            ["menu_quick", "menu_today", "menu_balance", "menu_debts", "menu_more"],
            callbacks);
        Assert.Equal("https://example.com/app?tg_cb=1234", rows[0][0].WebApp?.Url);
    }

    [Fact]
    public void More_menu_exposes_every_advanced_action_and_a_back_button()
    {
        var callbacks = BotNavigation.MoreMenu().InlineKeyboard
            .SelectMany(row => row)
            .Select(button => button.CallbackData!)
            .ToArray();

        Assert.Equal(
            [
                "menu_report",
                "menu_budget",
                "menu_goals",
                "menu_export",
                "menu_ask",
                "menu_help",
                "menu_home",
            ],
            callbacks);
    }

    [Fact]
    public void App_button_fallback_normalizes_a_username_with_at_prefix()
    {
        InlineKeyboardMarkup? menu = BotNavigation.OpenAppMenu(null, "@luyknhombot", 1234);

        Assert.NotNull(menu);
        Assert.Equal("https://t.me/luyknhombot?startapp", menu.InlineKeyboard.Single().Single().Url);
    }
}
