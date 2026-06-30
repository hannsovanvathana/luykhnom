namespace LuyKnhom.Api.Dtos;

public record KhqrResultDto(
    long InvoiceId,
    string QrString,
    string Md5,
    string PngBase64,
    Money Amount,
    string PersonName,
    DateTime ExpiresAt);

public record SetBakongAccountDto(string BakongAccountId);

/// <summary>Set the user's USD→KHR exchange rate (1 USD = N KHR).</summary>
public record SetExchangeRateDto(decimal UsdToKhrRate);

/// <summary>Live status of a KHQR invoice: "Pending" | "Paid" | "Expired".</summary>
public record KhqrStatusDto(long InvoiceId, string Status);
