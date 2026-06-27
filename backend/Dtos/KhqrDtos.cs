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

/// <summary>Live status of a KHQR invoice: "Pending" | "Paid" | "Expired".</summary>
public record KhqrStatusDto(long InvoiceId, string Status);
