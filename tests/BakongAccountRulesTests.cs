using LuyKnhom.Api.Services;

namespace LuyKnhom.Tests;

public class BakongAccountRulesTests
{
    [Theory]
    [InlineData("name@bank", "name@bank")]
    [InlineData("  name@bank  ", "name@bank")]
    [InlineData("user.name-01@bank_code", "user.name-01@bank_code")]
    public void TryNormalize_accepts_a_single_complete_account_id(string raw, string expected)
    {
        var valid = BakongAccountRules.TryNormalize(raw, out var normalized, out var error);

        Assert.True(valid);
        Assert.Equal(expected, normalized);
        Assert.Empty(error);
    }

    [Theory]
    [InlineData("")]
    [InlineData("name")]
    [InlineData("@bank")]
    [InlineData("name@")]
    [InlineData("name@@bank")]
    [InlineData("first last@bank")]
    public void TryNormalize_rejects_incomplete_or_ambiguous_values(string raw)
    {
        Assert.False(BakongAccountRules.TryNormalize(raw, out _, out var error));
        Assert.NotEmpty(error);
    }

    [Fact]
    public void TryNormalize_rejects_values_longer_than_the_database_column()
    {
        var raw = new string('a', BakongAccountRules.MaxLength - 4) + "@bank";

        Assert.False(BakongAccountRules.TryNormalize(raw, out _, out _));
    }

    [Fact]
    public void NormalizeOptional_allows_an_empty_person_account()
    {
        Assert.Null(BakongAccountRules.NormalizeOptional("  "));
    }
}
