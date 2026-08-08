namespace LuyKnhom.Api.Services;

/// <summary>
/// Converts Cambodia business-calendar periods to UTC query boundaries. Timestamps remain
/// stored in UTC; only day/month grouping uses the product's UTC+7 calendar.
/// </summary>
public static class FinanceCalendar
{
    public static readonly TimeSpan UtcOffset = TimeSpan.FromHours(7);

    public static DateTime ToLocal(DateTime utc) => EnsureUtc(utc).Add(UtcOffset);

    public static (DateTime Start, DateTime End) DayRangeUtc(DateTime utcNow)
    {
        var localDate = ToLocal(utcNow).Date;
        var start = DateTime.SpecifyKind(localDate - UtcOffset, DateTimeKind.Utc);
        return (start, start.AddDays(1));
    }

    public static (DateTime Start, DateTime End) MonthRangeUtc(int year, int month)
    {
        var localStart = new DateTime(year, month, 1, 0, 0, 0, DateTimeKind.Unspecified);
        var start = DateTime.SpecifyKind(localStart - UtcOffset, DateTimeKind.Utc);
        var localEnd = localStart.AddMonths(1);
        var end = DateTime.SpecifyKind(localEnd - UtcOffset, DateTimeKind.Utc);
        return (start, end);
    }

    public static (DateTime Start, DateTime End) MonthRangeUtc(DateTime utcNow)
    {
        var local = ToLocal(utcNow);
        return MonthRangeUtc(local.Year, local.Month);
    }

    public static DateTime BudgetMonth(int year, int month) =>
        new(year, month, 1, 0, 0, 0, DateTimeKind.Utc);

    private static DateTime EnsureUtc(DateTime value) => value.Kind switch
    {
        DateTimeKind.Utc => value,
        DateTimeKind.Local => value.ToUniversalTime(),
        _ => DateTime.SpecifyKind(value, DateTimeKind.Utc)
    };
}
