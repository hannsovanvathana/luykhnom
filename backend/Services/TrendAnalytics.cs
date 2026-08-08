using LuyKnhom.Api.Entities;

namespace LuyKnhom.Api.Services;

/// <summary>
/// Pure, side-effect-free analytics over transactions. No DB, no DI — every method is a
/// deterministic function of its inputs so it can be unit-tested directly (see
/// <c>LuyKnhom.Tests.TrendAnalyticsTests</c>). Mirrors the accounting rules used everywhere
/// else: operating income/expense EXCLUDES financing transfers (debt hand-overs/repayments),
/// and money never crosses currencies except via an explicit snapshot rate.
/// </summary>
public static class TrendAnalytics
{
    /// <summary>Minimal transaction projection the trend math needs.</summary>
    public readonly record struct TxLite(
        TransactionType Type, string Currency, long AmountMinor, DateTime OccurredAt, bool IsTransfer);

    /// <summary>One month of operating income/expense for a single currency.</summary>
    public record MonthPoint(string Month, long IncomeMinor, long ExpenseMinor);

    /// <summary>A currency's trailing monthly series, oldest → newest, gaps zero-filled.</summary>
    public record CurrencyTrend(string Currency, IReadOnlyList<MonthPoint> Months);

    /// <summary>
    /// Build a trailing <paramref name="months"/>-month income/expense series per currency,
    /// ending in the month of <paramref name="nowUtc"/>. Operating only — financing transfers
    /// are excluded (lending isn't an expense; collecting isn't income). Every month in the
    /// window appears for every currency, zero-filled when there was no activity, so the
    /// frontend can chart a continuous timeline. Currencies are ordered deterministically and
    /// only those with at least one operating transaction in the window are returned.
    /// </summary>
    public static IReadOnlyList<CurrencyTrend> BuildTrends(IEnumerable<TxLite> txs, DateTime nowUtc, int months)
    {
        if (months < 1) months = 1;

        var localNow = FinanceCalendar.ToLocal(nowUtc);
        var firstLocalMonth = new DateTime(localNow.Year, localNow.Month, 1).AddMonths(-(months - 1));
        var (firstMonth, _) = FinanceCalendar.MonthRangeUtc(firstLocalMonth.Year, firstLocalMonth.Month);

        // Ordered list of "yyyy-MM" keys covering the whole window.
        var monthKeys = Enumerable.Range(0, months)
            .Select(i => firstLocalMonth.AddMonths(i))
            .Select(MonthKey)
            .ToList();

        // Operating transactions inside the window only.
        var op = txs.Where(t => !t.IsTransfer && t.OccurredAt >= firstMonth).ToList();

        var result = new List<CurrencyTrend>();
        foreach (var cg in op.GroupBy(t => t.Currency).OrderBy(g => g.Key, StringComparer.Ordinal))
        {
            var agg = cg.GroupBy(t => MonthKey(FinanceCalendar.ToLocal(t.OccurredAt)))
                .ToDictionary(
                    g => g.Key,
                    g => (
                        Income: g.Where(t => t.Type == TransactionType.Income).Sum(t => t.AmountMinor),
                        Expense: g.Where(t => t.Type == TransactionType.Expense).Sum(t => t.AmountMinor)));

            var points = monthKeys
                .Select(k =>
                {
                    agg.TryGetValue(k, out var v); // default (0,0) when the month had no activity
                    return new MonthPoint(k, v.Income, v.Expense);
                })
                .ToList();

            result.Add(new CurrencyTrend(cg.Key, points));
        }

        return result;
    }

    /// <summary>
    /// Combine per-currency net worth into a single KHR figure. USD is converted at
    /// <paramref name="usdToKhrRate"/> (the same snapshot rate the report uses); KHR and any
    /// other currency pass through unchanged. This is the exact rule the financial-report
    /// endpoint applies, extracted so it can be verified in isolation.
    /// </summary>
    public static long CombineNetWorthKhr(
        IEnumerable<(string Currency, long NetWorthMinor)> blocks, decimal usdToKhrRate)
    {
        long combined = 0;
        foreach (var (currency, netWorthMinor) in blocks)
        {
            combined += currency == "USD"
                ? MoneyMath.UsdCentsToKhr(netWorthMinor, usdToKhrRate)
                : netWorthMinor;
        }
        return combined;
    }

    private static string MonthKey(DateTime d) => $"{d.Year:D4}-{d.Month:D2}";
}
