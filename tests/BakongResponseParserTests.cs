using LuyKnhom.Api.Services;
using Xunit;

namespace LuyKnhom.Tests;

public class BakongResponseParserTests
{
    [Fact]
    public void Paid_when_responseCode_0_and_data_object()
    {
        var json = """{ "responseCode": 0, "responseMessage": "Getting transaction successfully.", "errorCode": null, "data": { "hash": "abc", "amount": 1.0, "currency": "USD" } }""";
        Assert.True(BakongResponseParser.IsPaid(json));
    }

    [Theory]
    // not found yet (typical "unpaid" response)
    [InlineData("""{ "responseCode": 1, "responseMessage": "Transaction not found.", "errorCode": 1, "data": null }""")]
    // responseCode 0 but no transaction object
    [InlineData("""{ "responseCode": 0, "data": null }""")]
    [InlineData("""{ "responseCode": 0 }""")]
    // malformed / empty / non-object
    [InlineData("not json")]
    [InlineData("")]
    [InlineData(null)]
    [InlineData("[]")]
    public void NotPaid_for_unpaid_or_malformed(string? json)
    {
        Assert.False(BakongResponseParser.IsPaid(json));
    }
}
