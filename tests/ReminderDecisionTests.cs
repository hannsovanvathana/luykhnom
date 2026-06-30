using LuyKnhom.Api.Entities;
using LuyKnhom.Api.Services.Bot;
using Xunit;

namespace LuyKnhom.Tests;

public class ReminderDecisionTests
{
    private static readonly TimeSpan Cooldown = TimeSpan.FromMinutes(30);
    private static readonly DateTime CurrentTime = new(2026, 6, 26, 12, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void Rejects_non_receivable_direction()
    {
        var (canRemind, channel, skipReason) = ReminderDecision.Decide(
            DebtDirection.Payable,
            remaining: 5000L,
            debtorTelegramUserId: 12345L,
            lastRemindedAt: null,
            manual: true,
            cooldown: Cooldown,
            currentUtc: CurrentTime);

        Assert.False(canRemind);
        Assert.Equal(ReminderChannel.Skipped, channel);
        Assert.Equal("អាចរំលឹកបានតែបំណុលដែលត្រូវប្រមូលប៉ុណ្ណោះ", skipReason);
    }

    [Fact]
    public void Rejects_already_paid_debt()
    {
        var (canRemind, channel, skipReason) = ReminderDecision.Decide(
            DebtDirection.Receivable,
            remaining: 0L,
            debtorTelegramUserId: 12345L,
            lastRemindedAt: null,
            manual: true,
            cooldown: Cooldown,
            currentUtc: CurrentTime);

        Assert.False(canRemind);
        Assert.Equal(ReminderChannel.Skipped, channel);
        Assert.Equal("បំណុលនេះបានសងរួចរាល់ហើយ", skipReason);
    }

    [Fact]
    public void Manual_reminder_bypasses_cooldown()
    {
        var lastReminded = CurrentTime.AddMinutes(-10); // 10 mins ago (cooldown is 30 mins)

        // Product decision (ReminderDecision.cs): manual reminders have NO rate limit — the
        // owner can re-send whenever they want. The cooldown only governs automated sends.
        var (canRemind, channel, skipReason) = ReminderDecision.Decide(
            DebtDirection.Receivable,
            remaining: 5000L,
            debtorTelegramUserId: 12345L,
            lastRemindedAt: lastReminded,
            manual: true,
            cooldown: Cooldown,
            currentUtc: CurrentTime);

        Assert.True(canRemind);
        Assert.Equal(ReminderChannel.DebtorTelegram, channel);
        Assert.Null(skipReason);
    }

    [Fact]
    public void Allows_manual_reminder_after_cooldown_expires()
    {
        var lastReminded = CurrentTime.AddMinutes(-31); // 31 mins ago (cooldown is 30 mins)

        var (canRemind, channel, skipReason) = ReminderDecision.Decide(
            DebtDirection.Receivable,
            remaining: 5000L,
            debtorTelegramUserId: 12345L,
            lastRemindedAt: lastReminded,
            manual: true,
            cooldown: Cooldown,
            currentUtc: CurrentTime);

        Assert.True(canRemind);
        Assert.Equal(ReminderChannel.DebtorTelegram, channel);
        Assert.Null(skipReason);
    }

    [Fact]
    public void Automated_reminder_respects_cooldown()
    {
        var lastReminded = CurrentTime.AddMinutes(-10); // 10 mins ago (cooldown is 30 mins)

        // Automated sends honor the cooldown so a debtor is never double-pinged by the system.
        var (canRemind, channel, skipReason) = ReminderDecision.Decide(
            DebtDirection.Receivable,
            remaining: 5000L,
            debtorTelegramUserId: 12345L,
            lastRemindedAt: lastReminded,
            manual: false, // automated!
            cooldown: Cooldown,
            currentUtc: CurrentTime);

        Assert.False(canRemind);
        Assert.Equal(ReminderChannel.Skipped, channel);
        Assert.Contains("បានរំលឹករួចហើយ", skipReason);
    }

    [Fact]
    public void Routes_to_debtor_telegram_when_telegram_id_present()
    {
        var (canRemind, channel, skipReason) = ReminderDecision.Decide(
            DebtDirection.Receivable,
            remaining: 5000L,
            debtorTelegramUserId: 12345L,
            lastRemindedAt: null,
            manual: true,
            cooldown: Cooldown,
            currentUtc: CurrentTime);

        Assert.True(canRemind);
        Assert.Equal(ReminderChannel.DebtorTelegram, channel);
        Assert.Null(skipReason);
    }

    [Fact]
    public void Routes_to_owner_share_when_telegram_id_missing()
    {
        var (canRemind, channel, skipReason) = ReminderDecision.Decide(
            DebtDirection.Receivable,
            remaining: 5000L,
            debtorTelegramUserId: null, // missing!
            lastRemindedAt: null,
            manual: true,
            cooldown: Cooldown,
            currentUtc: CurrentTime);

        Assert.True(canRemind);
        Assert.Equal(ReminderChannel.OwnerShare, channel);
        Assert.Null(skipReason);
    }
}
