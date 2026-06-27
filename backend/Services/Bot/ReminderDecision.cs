using LuyKnhom.Api.Entities;

namespace LuyKnhom.Api.Services.Bot;

public static class ReminderDecision
{
    public static (bool CanRemind, ReminderChannel Channel, string? SkipReason) Decide(
        DebtDirection direction,
        long remaining,
        long? debtorTelegramUserId,
        DateTime? lastRemindedAt,
        bool manual,
        TimeSpan cooldown,
        DateTime currentUtc)
    {
        if (direction != DebtDirection.Receivable)
        {
            return (false, ReminderChannel.Skipped, "អាចរំលឹកបានតែបំណុលដែលត្រូវប្រមូលប៉ុណ្ណោះ");
        }

        if (remaining <= 0)
        {
            return (false, ReminderChannel.Skipped, "បំណុលនេះបានសងរួចរាល់ហើយ");
        }

        // If manual is true, we bypass the cooldown entirely (as requested: "it not have limit").
        if (!manual && lastRemindedAt.HasValue && currentUtc - lastRemindedAt.Value < cooldown)
        {
            var waitTime = cooldown - (currentUtc - lastRemindedAt.Value);
            var mins = (int)Math.Ceiling(waitTime.TotalMinutes);
            return (false, ReminderChannel.Skipped, $"បានរំលឹករួចហើយ (សូមរង់ចាំ {mins} នាទីទៀត)");
        }

        // Quiet hours: never auto-send at night (ICT = UTC+7). Manual reminders bypass this.
        if (!manual)
        {
            var ictHour = (currentUtc.Hour + 7) % 24;
            if (ictHour < 8 || ictHour >= 21)
                return (false, ReminderChannel.Skipped, "ក្រៅម៉ោងផ្ញើរំលឹក (ពេលយប់)");
        }

        if (debtorTelegramUserId.HasValue)
        {
            return (true, ReminderChannel.DebtorTelegram, null);
        }

        return (true, ReminderChannel.OwnerShare, null);
    }
}
