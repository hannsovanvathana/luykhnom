using LuyKnhom.Api.Entities;
using LuyKnhom.Api.Services.Bot;
using Xunit;

namespace LuyKnhom.Tests;

public class QuickAddParserTests
{
    [Theory]
    // input, keyword, amountMinor, currency, type
    [InlineData("កាហ្វេ 5000", "កាហ្វេ", 5000L, "KHR", TransactionType.Expense)]
    [InlineData("5k coffee", "coffee", 5000L, "KHR", TransactionType.Expense)]
    [InlineData("5.5k", "", 5500L, "KHR", TransactionType.Expense)]
    [InlineData("12,500 ម្ហូប", "ម្ហូប", 12500L, "KHR", TransactionType.Expense)]
    [InlineData("$3.50 lunch", "lunch", 350L, "USD", TransactionType.Expense)]
    [InlineData("lunch 3.50$", "lunch", 350L, "USD", TransactionType.Expense)]
    [InlineData("+50000 ប្រាក់ខែ", "ប្រាក់ខែ", 50000L, "KHR", TransactionType.Income)]
    [InlineData("ប្រាក់ខែ 900000", "ប្រាក់ខែ", 900000L, "KHR", TransactionType.Income)]
    [InlineData("៛2000 ទឹក", "ទឹក", 2000L, "KHR", TransactionType.Expense)]
    public void Parses_valid_inputs(string input, string keyword, long minor, string currency, TransactionType type)
    {
        var result = QuickAddParser.Parse(input);
        Assert.NotNull(result);
        Assert.Equal(keyword, result!.Keyword);
        Assert.Equal(minor, result.AmountMinor);
        Assert.Equal(currency, result.Currency);
        Assert.Equal(type, result.Type);
    }

    [Theory]
    [InlineData("ប្រាក់ខែ")]     // no amount
    [InlineData("hello")]         // no amount
    [InlineData("   ")]           // whitespace
    [InlineData("")]              // empty
    [InlineData(null)]            // null
    [InlineData("coffee 0")]      // zero amount
    public void Rejects_invalid_inputs(string? input)
    {
        Assert.Null(QuickAddParser.Parse(input));
    }
}
