using kh.gov.nbc.bakong_khqr;
using kh.gov.nbc.bakong_khqr.model;
using LuyKnhom.Api.Data;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Entities;
using Microsoft.EntityFrameworkCore;
using QRCoder;

namespace LuyKnhom.Api.Services;

public interface IKhqrService
{
    Task<KhqrResultDto> GenerateForDebtAsync(long userId, long debtId);
    /// <summary>Generate a standalone "collect money" KHQR. amountMinor &lt;= 0 → an
    /// open-amount (static) QR the payer types the amount into.</summary>
    Task<KhqrResultDto> GenerateAsync(long userId, long amountMinor, string currency);
    Task<byte[]?> GetImageAsync(long userId, long invoiceId);
}

public class KhqrService : IKhqrService
{
    private readonly AppDbContext _db;
    public KhqrService(AppDbContext db) => _db = db;

    public async Task<KhqrResultDto> GenerateForDebtAsync(long userId, long debtId)
    {
        var user = await _db.Users.FindAsync(userId)
                   ?? throw new ArgumentException("User not found");
        if (string.IsNullOrWhiteSpace(user.BakongAccountId))
            throw new InvalidOperationException("Set your Bakong account id first");

        var debt = await _db.Debts
            .Include(d => d.Person)
            .Include(d => d.Payments)
            .FirstOrDefaultAsync(d => d.Id == debtId && d.UserId == userId)
            ?? throw new ArgumentException("Debt not found");

        var paid = debt.Payments
            .Where(p => p.VerificationStatus == PaymentVerificationStatus.Approved)
            .Sum(p => p.AmountMinor);
        var remaining = debt.PrincipalMinor - paid;
        if (remaining <= 0)
            throw new InvalidOperationException("Debt is already fully paid");

        // Bakong's own floor: KHR QRs need at least 100 riel, USD QRs at least $0.01.
        if (debt.Currency == "KHR" && remaining < 100)
            throw new InvalidOperationException("ចំនួនតូចជាងកំណត់ — យ៉ាងតិច 100៛");
        if (debt.Currency == "USD" && remaining < 1)
            throw new InvalidOperationException("ចំនួនតូចជាងកំណត់ — យ៉ាងតិច $0.01");

        var expiresAt = DateTime.UtcNow.AddDays(1);

        // Bakong expects whole riel for KHR and a 2-decimal value for USD.
        var amount = debt.Currency == "USD" ? remaining / 100.0 : remaining;

        var info = new IndividualInfo
        {
            BakongAccountID = GetBakongAccountIdForCurrency(user.BakongAccountId, debt.Currency),
            MerchantName = string.IsNullOrWhiteSpace(user.DisplayName) ? "LuyKnhom" : user.DisplayName,
            MerchantCity = "Phnom Penh",
            Currency = debt.Currency == "USD" ? KHQRCurrency.USD : KHQRCurrency.KHR,
            Amount = amount,
            BillNumber = $"DEBT{debt.Id}",
            ExpirationTimestamp = new DateTimeOffset(expiresAt).ToUnixTimeMilliseconds()
        };

        var response = BakongKHQR.GenerateIndividual(info);
        if (response?.Data is null || string.IsNullOrEmpty(response.Data.QR))
            throw new InvalidOperationException(
                $"KHQR generation failed: {response?.Status?.Message ?? "unknown error"}");

        var qrString = response.Data.QR;
        var md5 = response.Data.MD5;

        var invoice = new KhqrInvoice
        {
            UserId = userId,
            DebtId = debt.Id,
            AmountMinor = remaining,
            Currency = debt.Currency,
            Md5 = md5,
            QrString = qrString,
            Status = KhqrStatus.Pending,
            ExpiresAt = expiresAt,
            CreatedAt = DateTime.UtcNow
        };
        _db.KhqrInvoices.Add(invoice);
        await _db.SaveChangesAsync();

        var png = RenderPng(qrString);
        return new KhqrResultDto(
            invoice.Id, qrString, md5, Convert.ToBase64String(png),
            new Money(remaining, debt.Currency), debt.Person.Name, expiresAt);
    }

    public async Task<KhqrResultDto> GenerateAsync(long userId, long amountMinor, string currency)
    {
        var user = await _db.Users.FindAsync(userId)
                   ?? throw new ArgumentException("User not found");
        if (string.IsNullOrWhiteSpace(user.BakongAccountId))
            throw new InvalidOperationException("Set your Bakong account id first");

        currency = CurrencyRules.Normalize(currency);
        if (!CurrencyRules.IsSupported(currency)) currency = CurrencyRules.Base;

        var hasAmount = amountMinor > 0;
        // Bakong's own floor: KHR QRs need at least 100 riel, USD QRs at least $0.01.
        // Ceiling: cap a single QR at $10,000 / 40,000,000៛ so a typo (extra zero)
        // can't produce an absurd invoice. Clear messages instead of cryptic SDK errors.
        if (hasAmount)
        {
            if (currency == "KHR" && amountMinor < 100)
                throw new InvalidOperationException("ចំនួនតូចជាងកំណត់ — យ៉ាងតិច 100៛");
            if (currency == "USD" && amountMinor < 1)
                throw new InvalidOperationException("ចំនួនតូចជាងកំណត់ — យ៉ាងតិច $0.01");
            if (currency == "KHR" && amountMinor > 40_000_000)
                throw new InvalidOperationException("ចំនួនធំជាងកំណត់ — អតិបរមា 40,000,000៛");
            if (currency == "USD" && amountMinor > 1_000_000) // $10,000 in cents
                throw new InvalidOperationException("ចំនួនធំជាងកំណត់ — អតិបរមា $10,000");
        }

        // Bakong expects whole riel for KHR and a 2-decimal value for USD.
        var amount = currency == "USD" ? amountMinor / 100.0 : amountMinor;
        var expiresAt = DateTime.UtcNow.AddDays(1);

        var info = new IndividualInfo
        {
            BakongAccountID = GetBakongAccountIdForCurrency(user.BakongAccountId, currency),
            MerchantName = string.IsNullOrWhiteSpace(user.DisplayName) ? "LuyKnhom" : user.DisplayName,
            MerchantCity = "Phnom Penh",
            Currency = currency == "USD" ? KHQRCurrency.USD : KHQRCurrency.KHR,
            // 0 → a static/open-amount QR (payer types the amount).
            Amount = hasAmount ? amount : 0,
            BillNumber = $"PAY{DateTime.UtcNow:yyMMddHHmmss}",
            ExpirationTimestamp = new DateTimeOffset(expiresAt).ToUnixTimeMilliseconds()
        };

        var response = BakongKHQR.GenerateIndividual(info);
        if (response?.Data is null || string.IsNullOrEmpty(response.Data.QR))
            throw new InvalidOperationException(
                $"KHQR generation failed: {response?.Status?.Message ?? "unknown error"}");

        var qrString = response.Data.QR;
        var md5 = response.Data.MD5;

        var invoice = new KhqrInvoice
        {
            UserId = userId,
            DebtId = null,
            AmountMinor = amountMinor > 0 ? amountMinor : 0,
            Currency = currency,
            Md5 = md5,
            QrString = qrString,
            Status = KhqrStatus.Pending,
            ExpiresAt = expiresAt,
            CreatedAt = DateTime.UtcNow
        };
        _db.KhqrInvoices.Add(invoice);
        await _db.SaveChangesAsync();

        var png = RenderPng(qrString);
        return new KhqrResultDto(
            invoice.Id, qrString, md5, Convert.ToBase64String(png),
            new Money(invoice.AmountMinor, currency),
            string.IsNullOrWhiteSpace(user.DisplayName) ? "LuyKnhom" : user.DisplayName, expiresAt);
    }

    public async Task<byte[]?> GetImageAsync(long userId, long invoiceId)
    {
        var invoice = await _db.KhqrInvoices
            .FirstOrDefaultAsync(i => i.Id == invoiceId && i.UserId == userId);
        return invoice is null ? null : RenderPng(invoice.QrString);
    }

    /// <summary>Render the QR payload to a PNG using QRCoder's cross-platform encoder.</summary>
    private static byte[] RenderPng(string qrString)
    {
        using var generator = new QRCodeGenerator();
        using var data = generator.CreateQrCode(qrString, QRCodeGenerator.ECCLevel.M);
        var png = new PngByteQRCode(data);
        return png.GetGraphic(20);
    }

    private static string GetBakongAccountIdForCurrency(string baseAccountId, string currency)
    {
        if (string.IsNullOrWhiteSpace(baseAccountId)) return baseAccountId;

        var parts = baseAccountId.Split('@');
        if (parts.Length != 2) return baseAccountId;

        var username = parts[0];
        var domain = parts[1].ToLowerInvariant();

        if (currency == "USD")
        {
            if (domain == "bkrt") return $"{username}@bkus";
            if (domain == "khr") return $"{username}@usd";
        }
        else if (currency == "KHR")
        {
            if (domain == "bkus") return $"{username}@bkrt";
            if (domain == "usd") return $"{username}@khr";
        }

        return baseAccountId;
    }
}
