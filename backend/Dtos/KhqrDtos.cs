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
