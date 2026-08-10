using LuyKnhom.Api.Auth;
using LuyKnhom.Api.Data;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Entities;
using LuyKnhom.Api.Services;
using LuyKnhom.Api.Services.Bot;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace LuyKnhom.Tests;

public class TransactionGiftSyncTests
{
    [Fact]
    public async Task Delete_transaction_also_deletes_its_linked_gift()
    {
        await using var fixture = await GiftFixture.CreateAsync();

        Assert.True(await fixture.Service.DeleteAsync(fixture.UserId, fixture.TransactionId));
        Assert.False(await fixture.Db.Transactions.AnyAsync(t => t.Id == fixture.TransactionId));
        Assert.False(await fixture.Db.Gifts.AnyAsync(g => g.Id == fixture.GiftId));
    }

    [Fact]
    public async Task Update_transaction_keeps_its_linked_gift_amount_direction_and_date_in_sync()
    {
        await using var fixture = await GiftFixture.CreateAsync();
        var occurredAt = new DateTime(2026, 7, 31, 8, 30, 0, DateTimeKind.Utc);

        var result = await fixture.Service.UpdateAsync(
            fixture.UserId,
            fixture.TransactionId,
            new UpdateTransactionDto(
                TransactionType.Expense,
                725,
                "USD",
                null,
                "updated gift",
                occurredAt,
                4050m));

        Assert.NotNull(result);
        var gift = await fixture.Db.Gifts.SingleAsync(g => g.Id == fixture.GiftId);
        Assert.Equal(GiftDirection.Given, gift.Direction);
        Assert.Equal(725, gift.AmountMinor);
        Assert.Equal("USD", gift.Currency);
        Assert.Equal(4050m, gift.RateSnapshot);
        Assert.Equal(occurredAt, gift.Date);
        Assert.Equal("updated gift", gift.Note);
    }

    private sealed class GiftFixture : IAsyncDisposable
    {
        private GiftFixture(AppDbContext db, TransactionService service, long userId, long transactionId, long giftId)
        {
            Db = db;
            Service = service;
            UserId = userId;
            TransactionId = transactionId;
            GiftId = giftId;
        }

        public AppDbContext Db { get; }
        public TransactionService Service { get; }
        public long UserId { get; }
        public long TransactionId { get; }
        public long GiftId { get; }

        public static async Task<GiftFixture> CreateAsync()
        {
            var options = new DbContextOptionsBuilder<AppDbContext>()
                .UseInMemoryDatabase(Guid.NewGuid().ToString())
                .Options;
            var db = new AppDbContext(options);

            var user = new User { DisplayName = "Test user", UsdToKhrRate = 4100m };
            db.Users.Add(user);
            await db.SaveChangesAsync();

            var person = new Person { UserId = user.Id, Name = "Friend" };
            db.Persons.Add(person);
            await db.SaveChangesAsync();

            var transaction = new Transaction
            {
                UserId = user.Id,
                Type = TransactionType.Income,
                AmountMinor = 500,
                Currency = "USD",
                RateSnapshot = 4100m,
                Note = "gift received",
                OccurredAt = DateTime.UtcNow,
                CreatedAt = DateTime.UtcNow,
            };
            db.Transactions.Add(transaction);
            await db.SaveChangesAsync();

            var gift = new Gift
            {
                UserId = user.Id,
                PersonId = person.Id,
                Direction = GiftDirection.Received,
                AmountMinor = transaction.AmountMinor,
                Currency = transaction.Currency,
                RateSnapshot = transaction.RateSnapshot,
                Date = transaction.OccurredAt,
                TransactionId = transaction.Id,
            };
            db.Gifts.Add(gift);
            await db.SaveChangesAsync();

            var sender = new TelegramSender(
                Options.Create(new TelegramOptions()),
                NullLogger<TelegramSender>.Instance);
            var service = new TransactionService(
                db,
                new NotificationService(db),
                sender,
                new WalletService(db),
                new CategoryMemoryService(db, NullLogger<CategoryMemoryService>.Instance),
                NullLogger<TransactionService>.Instance);

            return new GiftFixture(db, service, user.Id, transaction.Id, gift.Id);
        }

        public ValueTask DisposeAsync() => Db.DisposeAsync();
    }
}

public class OpeningBalanceTransactionTests
{
    [Fact]
    public async Task Opening_balance_is_manageable_and_can_be_deleted_from_history()
    {
        await using var fixture = await OpeningBalanceFixture.CreateAsync();

        var listed = Assert.Single(await fixture.Service.ListAsync(fixture.UserId, "2026-07"));
        Assert.Equal("OpeningBalance", listed.SourceKind);
        Assert.True(listed.CanEdit);
        Assert.True(listed.CanDelete);

        Assert.True(await fixture.Service.DeleteAsync(fixture.UserId, fixture.TransactionId));
        Assert.False(await fixture.Db.Transactions.AnyAsync(t => t.Id == fixture.TransactionId));
    }

    [Fact]
    public async Task Opening_balance_stays_manageable_after_its_wallet_is_deleted()
    {
        await using var fixture = await OpeningBalanceFixture.CreateAsync();
        var row = await fixture.Db.Transactions.SingleAsync(t => t.Id == fixture.TransactionId);
        row.WalletId = null;
        await fixture.Db.SaveChangesAsync();

        var listed = Assert.Single(await fixture.Service.ListAsync(fixture.UserId, "2026-07"));
        Assert.Equal("OpeningBalance", listed.SourceKind);
        Assert.True(listed.CanEdit);
        Assert.True(listed.CanDelete);

        Assert.True(await fixture.Service.DeleteAsync(fixture.UserId, fixture.TransactionId));
        Assert.False(await fixture.Db.Transactions.AnyAsync(t => t.Id == fixture.TransactionId));
    }

    [Fact]
    public async Task Editing_opening_balance_preserves_its_ledger_semantics_and_wallet()
    {
        await using var fixture = await OpeningBalanceFixture.CreateAsync();
        var changedAt = new DateTime(2026, 7, 30, 20, 0, 0, DateTimeKind.Utc);

        var result = await fixture.Service.UpdateAsync(
            fixture.UserId,
            fixture.TransactionId,
            new UpdateTransactionDto(
                TransactionType.Expense,
                650,
                "USD",
                null,
                "attempted overwrite",
                changedAt,
                4000m,
                fixture.WalletId));

        Assert.NotNull(result);
        var row = await fixture.Db.Transactions.SingleAsync(t => t.Id == fixture.TransactionId);
        Assert.True(row.IsTransfer);
        Assert.Equal(TransactionType.Income, row.Type);
        Assert.Equal(650, row.AmountMinor);
        Assert.Equal(WalletService.OpeningBalanceNote, row.Note);
        Assert.Equal(fixture.WalletId, row.WalletId);
    }

    [Fact]
    public async Task Debt_style_transfer_remains_protected()
    {
        await using var fixture = await OpeningBalanceFixture.CreateAsync();
        var row = await fixture.Db.Transactions.SingleAsync(t => t.Id == fixture.TransactionId);
        row.WalletId = null;
        row.Note = "loan principal";
        await fixture.Db.SaveChangesAsync();

        await Assert.ThrowsAsync<ArgumentException>(() =>
            fixture.Service.DeleteAsync(fixture.UserId, fixture.TransactionId));
    }

    private sealed class OpeningBalanceFixture : IAsyncDisposable
    {
        private OpeningBalanceFixture(AppDbContext db, TransactionService service, long userId, long walletId, long transactionId)
        {
            Db = db;
            Service = service;
            UserId = userId;
            WalletId = walletId;
            TransactionId = transactionId;
        }

        public AppDbContext Db { get; }
        public TransactionService Service { get; }
        public long UserId { get; }
        public long WalletId { get; }
        public long TransactionId { get; }

        public static async Task<OpeningBalanceFixture> CreateAsync()
        {
            var options = new DbContextOptionsBuilder<AppDbContext>()
                .UseInMemoryDatabase(Guid.NewGuid().ToString())
                .Options;
            var db = new AppDbContext(options);
            var user = new User { DisplayName = "Test user", UsdToKhrRate = 4100m };
            db.Users.Add(user);
            await db.SaveChangesAsync();

            var wallet = new Wallet { UserId = user.Id, Name = "From Family", Icon = "cash" };
            db.Wallets.Add(wallet);
            await db.SaveChangesAsync();

            var transaction = new Transaction
            {
                UserId = user.Id,
                WalletId = wallet.Id,
                Type = TransactionType.Income,
                AmountMinor = 500,
                Currency = "USD",
                RateSnapshot = 4100m,
                IsTransfer = true,
                Note = WalletService.OpeningBalanceNote,
                OccurredAt = new DateTime(2026, 7, 31, 2, 0, 0, DateTimeKind.Utc),
                CreatedAt = DateTime.UtcNow,
            };
            db.Transactions.Add(transaction);
            await db.SaveChangesAsync();

            var sender = new TelegramSender(
                Options.Create(new TelegramOptions()),
                NullLogger<TelegramSender>.Instance);
            var service = new TransactionService(
                db,
                new NotificationService(db),
                sender,
                new WalletService(db),
                new CategoryMemoryService(db, NullLogger<CategoryMemoryService>.Instance),
                NullLogger<TransactionService>.Instance);
            return new OpeningBalanceFixture(db, service, user.Id, wallet.Id, transaction.Id);
        }

        public ValueTask DisposeAsync() => Db.DisposeAsync();
    }
}
