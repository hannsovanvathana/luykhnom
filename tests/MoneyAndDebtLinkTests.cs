using LuyKnhom.Api.Services;
using LuyKnhom.Api.Services.Bot;
using Microsoft.Extensions.Configuration;

namespace LuyKnhom.Tests;

public class MoneyMathTests
{
    [Theory]
    [InlineData(100, 4100, 4100)]
    [InlineData(1, 4100, 41)]
    [InlineData(105, 4000, 4200)]
    [InlineData(1, 4050, 41)]
    public void UsdCentsToKhr_converts_minor_units_without_treating_cents_as_dollars(
        long usdCents, decimal rate, long expectedKhr)
    {
        Assert.Equal(expectedKhr, MoneyMath.UsdCentsToKhr(usdCents, rate));
    }

    [Fact]
    public void UsdCentsToKhr_rejects_non_positive_rates()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => MoneyMath.UsdCentsToKhr(100, 0));
    }

    [Fact]
    public void ConvertToKhr_leaves_khr_minor_units_unchanged()
    {
        Assert.Equal(12_345, MoneyMath.ConvertToKhr(12_345, "KHR", 4100));
    }

    [Fact]
    public void CashBalance_adds_income_and_subtracts_expense_without_currency_conversion()
    {
        var balance = MoneyMath.CashBalance(new[]
        {
            (true, 20_000L),
            (false, 3_500L),
            (true, 500L)
        });

        Assert.Equal(17_000, balance);
    }

    [Fact]
    public void NetWorth_keeps_a_loan_handover_value_neutral()
    {
        // Lending 100 reduces cash by 100 and creates a 100 receivable.
        Assert.Equal(0, MoneyMath.NetWorth(-100, 100, 0));
    }

    [Fact]
    public void NetWorth_subtracts_payables()
    {
        Assert.Equal(75_000, MoneyMath.NetWorth(100_000, 25_000, 50_000));
    }
}

public class DebtLinkTokenTests
{
    private static DebtLinkToken Create() => new(new ConfigurationBuilder()
        .AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Jwt:Key"] = "test-only-secret-that-is-long-enough-for-signing"
        })
        .Build());

    [Fact]
    public void Token_is_valid_only_for_the_signed_debt()
    {
        var links = Create();
        var token = links.Create(42);

        Assert.True(links.IsValid(42, token));
        Assert.False(links.IsValid(43, token));
    }

    [Fact]
    public void Token_rejects_tampering_and_malformed_input()
    {
        var links = Create();
        var token = links.Create(42);
        var tampered = token[..^1] + (token[^1] == 'A' ? 'B' : 'A');

        Assert.False(links.IsValid(42, tampered));
        Assert.False(links.IsValid(42, "not@base64"));
    }
}

public class FinanceCalendarTests
{
    [Fact]
    public void DayRange_uses_cambodia_midnight_in_utc()
    {
        var (start, end) = FinanceCalendar.DayRangeUtc(new DateTime(2026, 8, 8, 18, 30, 0, DateTimeKind.Utc));

        Assert.Equal(new DateTime(2026, 8, 8, 17, 0, 0, DateTimeKind.Utc), start);
        Assert.Equal(new DateTime(2026, 8, 9, 17, 0, 0, DateTimeKind.Utc), end);
    }

    [Fact]
    public void MonthRange_includes_local_first_hours_after_utc_month_end()
    {
        var (start, end) = FinanceCalendar.MonthRangeUtc(2026, 8);

        Assert.Equal(new DateTime(2026, 7, 31, 17, 0, 0, DateTimeKind.Utc), start);
        Assert.Equal(new DateTime(2026, 8, 31, 17, 0, 0, DateTimeKind.Utc), end);
    }
}
