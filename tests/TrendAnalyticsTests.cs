using LuyKnhom.Api.Entities;
using LuyKnhom.Api.Services;
using Xunit;

namespace LuyKnhom.Tests;

public class TrendAnalyticsTests
{
    // Fixed "now" so the trailing-window math is deterministic.
    private static readonly DateTime Now = new(2026, 6, 15, 10, 0, 0, DateTimeKind.Utc);

    private static TrendAnalytics.TxLite Tx(
        TransactionType type, string currency, long amount, DateTime when, bool isTransfer = false)
        => new(type, currency, amount, when, isTransfer);

    [Fact]
    public void BuildTrends_returns_one_point_per_month_in_window_oldest_to_newest()
    {
        var trends = TrendAnalytics.BuildTrends(
            new[] { Tx(TransactionType.Income, "KHR", 100, Now) }, Now, months: 6);

        var khr = Assert.Single(trends);
        Assert.Equal("KHR", khr.Currency);
        Assert.Equal(6, khr.Months.Count);
        Assert.Equal(new[] { "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06" },
            khr.Months.Select(m => m.Month).ToArray());
    }

    [Fact]
    public void BuildTrends_zero_fills_months_without_activity()
    {
        // Only a March income; every other month must still be present with zeros.
        var trends = TrendAnalytics.BuildTrends(
            new[] { Tx(TransactionType.Income, "KHR", 5000, new DateTime(2026, 3, 2, 0, 0, 0, DateTimeKind.Utc)) },
            Now, months: 6);

        var months = Assert.Single(trends).Months;
        var march = months.Single(m => m.Month == "2026-03");
        Assert.Equal(5000, march.IncomeMinor);
        Assert.Equal(0, march.ExpenseMinor);
        Assert.All(months.Where(m => m.Month != "2026-03"),
            m => Assert.Equal((0L, 0L), (m.IncomeMinor, m.ExpenseMinor)));
    }

    [Fact]
    public void BuildTrends_sums_income_and_expense_separately_within_a_month()
    {
        var trends = TrendAnalytics.BuildTrends(new[]
        {
            Tx(TransactionType.Income, "KHR", 1000, Now),
            Tx(TransactionType.Income, "KHR", 500, Now),
            Tx(TransactionType.Expense, "KHR", 200, Now),
            Tx(TransactionType.Expense, "KHR", 300, Now),
        }, Now, months: 3);

        var june = Assert.Single(trends).Months.Single(m => m.Month == "2026-06");
        Assert.Equal(1500, june.IncomeMinor);
        Assert.Equal(500, june.ExpenseMinor);
    }

    [Fact]
    public void BuildTrends_excludes_financing_transfers()
    {
        var trends = TrendAnalytics.BuildTrends(new[]
        {
            Tx(TransactionType.Income, "KHR", 1000, Now),                 // operating income
            Tx(TransactionType.Income, "KHR", 9999, Now, isTransfer: true), // debt collection — must NOT count
            Tx(TransactionType.Expense, "KHR", 400, Now),                 // operating expense
            Tx(TransactionType.Expense, "KHR", 8888, Now, isTransfer: true),// lending hand-over — must NOT count
        }, Now, months: 1);

        var june = Assert.Single(trends).Months.Single(m => m.Month == "2026-06");
        Assert.Equal(1000, june.IncomeMinor);
        Assert.Equal(400, june.ExpenseMinor);
    }

    [Fact]
    public void BuildTrends_splits_currencies_and_orders_them_deterministically()
    {
        var trends = TrendAnalytics.BuildTrends(new[]
        {
            Tx(TransactionType.Income, "USD", 250, Now),
            Tx(TransactionType.Income, "KHR", 7000, Now),
        }, Now, months: 1);

        Assert.Equal(new[] { "KHR", "USD" }, trends.Select(c => c.Currency).ToArray());
        Assert.Equal(7000, trends.First(c => c.Currency == "KHR").Months[^1].IncomeMinor);
        Assert.Equal(250, trends.First(c => c.Currency == "USD").Months[^1].IncomeMinor);
    }

    [Fact]
    public void BuildTrends_ignores_transactions_older_than_the_window()
    {
        var trends = TrendAnalytics.BuildTrends(new[]
        {
            Tx(TransactionType.Income, "KHR", 100, Now),
            Tx(TransactionType.Income, "KHR", 999, new DateTime(2025, 12, 31, 0, 0, 0, DateTimeKind.Utc)), // before 6-mo window
        }, Now, months: 6);

        var total = Assert.Single(trends).Months.Sum(m => m.IncomeMinor);
        Assert.Equal(100, total); // the December row is outside 2026-01..2026-06
    }

    [Fact]
    public void BuildTrends_returns_empty_when_no_operating_activity()
    {
        var trends = TrendAnalytics.BuildTrends(new[]
        {
            Tx(TransactionType.Income, "KHR", 5000, Now, isTransfer: true),
        }, Now, months: 6);

        Assert.Empty(trends);
    }

    [Fact]
    public void CombineNetWorthKhr_passes_through_khr_unchanged()
    {
        var combined = TrendAnalytics.CombineNetWorthKhr(
            new[] { ("KHR", 120_000L) }, usdToKhrRate: 4100m);
        Assert.Equal(120_000, combined);
    }

    [Fact]
    public void CombineNetWorthKhr_converts_usd_cents_to_riel()
    {
        // 25.00 USD at 4100 KHR/USD = 102,500 KHR.
        var combined = TrendAnalytics.CombineNetWorthKhr(
            new[] { ("USD", 2500L) }, usdToKhrRate: 4100m);
        Assert.Equal(102_500, combined);
    }

    [Fact]
    public void BuildTrends_groups_utc_evening_into_next_cambodia_month()
    {
        var now = new DateTime(2026, 8, 1, 1, 0, 0, DateTimeKind.Utc);
        var row = Tx(TransactionType.Expense, "KHR", 500,
            new DateTime(2026, 7, 31, 18, 0, 0, DateTimeKind.Utc));

        var august = Assert.Single(TrendAnalytics.BuildTrends(new[] { row }, now, 1)).Months.Single();
        Assert.Equal("2026-08", august.Month);
        Assert.Equal(500, august.ExpenseMinor);
    }

    [Fact]
    public void CombineNetWorthKhr_sums_mixed_currencies()
    {
        var combined = TrendAnalytics.CombineNetWorthKhr(
            new[] { ("KHR", 50_000L), ("USD", 1000L) }, usdToKhrRate: 4000m);
        // 50,000 KHR + 10.00 USD at 4000 KHR/USD = 90,000 KHR.
        Assert.Equal(90_000, combined);
    }

    [Fact]
    public void CombineNetWorthKhr_handles_negative_net_worth()
    {
        var combined = TrendAnalytics.CombineNetWorthKhr(
            new[] { ("KHR", -30_000L), ("USD", -100L) }, usdToKhrRate: 4100m);
        Assert.Equal(-34_100, combined);
    }
}
