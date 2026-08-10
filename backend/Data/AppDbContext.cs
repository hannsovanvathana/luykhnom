using LuyKnhom.Api.Entities;
using Microsoft.EntityFrameworkCore;

namespace LuyKnhom.Api.Data;

public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

    public DbSet<User> Users => Set<User>();
    public DbSet<Category> Categories => Set<Category>();
    public DbSet<Transaction> Transactions { get; set; } = null!;
    public DbSet<Person> Persons { get; set; } = null!;
    public DbSet<Debt> Debts { get; set; } = null!;
    public DbSet<DebtPayment> DebtPayments => Set<DebtPayment>();
    public DbSet<Budget> Budgets => Set<Budget>();
    public DbSet<Goal> Goals { get; set; } = null!;
    public DbSet<Tontine> Tontines { get; set; } = null!;
    public DbSet<TontineMember> TontineMembers { get; set; } = null!;
    public DbSet<Wallet> Wallets { get; set; } = null!;
    public DbSet<WalletShare> WalletShares { get; set; } = null!;
    public DbSet<Transfer> Transfers { get; set; } = null!;
    public DbSet<KhqrInvoice> KhqrInvoices => Set<KhqrInvoice>();
    public DbSet<Notification> Notifications => Set<Notification>();
    public DbSet<UserAchievement> UserAchievements => Set<UserAchievement>();
    public DbSet<Subscription> Subscriptions => Set<Subscription>();
    public DbSet<Gift> Gifts => Set<Gift>();
    public DbSet<UserPreference> UserPreferences => Set<UserPreference>();
    public DbSet<TransactionCategoryMemory> TransactionCategoryMemories => Set<TransactionCategoryMemory>();
    public DbSet<TransactionImage> TransactionImages => Set<TransactionImage>();
    public DbSet<Product> Products => Set<Product>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        base.OnModelCreating(b);

        // ----- User -----
        b.Entity<User>(e =>
        {
            e.HasIndex(x => x.TelegramUserId).IsUnique().HasFilter("[TelegramUserId] IS NOT NULL");
            e.Property(x => x.DisplayName).HasMaxLength(200).IsRequired();
            e.Property(x => x.Username).HasMaxLength(100);
            e.Property(x => x.LanguageCode).HasMaxLength(10);
            e.Property(x => x.BakongAccountId).HasMaxLength(100);
            e.Property(x => x.UsdToKhrRate).HasColumnType("decimal(18,6)").HasDefaultValue(4100m);
        });

        // ----- Category -----
        b.Entity<Category>(e =>
        {
            e.Property(x => x.Type).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.NameKh).HasMaxLength(100).IsRequired();
            e.Property(x => x.NameEn).HasMaxLength(100).IsRequired();
            e.Property(x => x.Icon).HasMaxLength(50);
            e.HasIndex(x => x.UserId);
            e.HasOne(x => x.User).WithMany(u => u.Categories)
                .HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        // ----- Transaction -----
        b.Entity<Transaction>(e =>
        {
            e.Property(x => x.Type).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.Currency).HasColumnType("char(3)").IsRequired();
            e.Property(x => x.RateSnapshot).HasColumnType("decimal(18,6)");
            e.Property(x => x.Note).HasMaxLength(500);
            e.Property(x => x.PlaceName).HasMaxLength(200);
            e.HasIndex(x => x.UserId);
            e.HasIndex(x => x.CategoryId);
            e.HasIndex(x => new { x.UserId, x.OccurredAt });
            e.HasOne(x => x.User).WithMany(u => u.Transactions)
                .HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            // NoAction (not SetNull) to avoid multiple cascade paths to Users.
            e.HasOne(x => x.Category).WithMany(c => c.Transactions)
                .HasForeignKey(x => x.CategoryId).OnDelete(DeleteBehavior.NoAction);
        });

        // ----- Goal -----
        b.Entity<Goal>(e =>
        {
            e.Property(x => x.Title).HasMaxLength(200).IsRequired();
            e.Property(x => x.Currency).HasColumnType("char(3)").IsRequired();
            e.HasIndex(x => x.UserId);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        // ----- Wallet + Transfer + WalletShare -----
        b.Entity<Wallet>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(100).IsRequired();
            e.Property(x => x.Icon).HasMaxLength(40).IsRequired();
            e.HasIndex(x => x.UserId);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<WalletShare>(e =>
        {
            e.Property(x => x.Role).HasMaxLength(20).IsRequired();
            e.HasIndex(x => new { x.WalletId, x.UserId }).IsUnique();
            e.HasOne(x => x.Wallet).WithMany().HasForeignKey(x => x.WalletId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.NoAction);
        });
        b.Entity<Transfer>(e =>
        {
            e.Property(x => x.Currency).HasColumnType("char(3)").IsRequired();
            e.Property(x => x.Note).HasMaxLength(500);
            e.HasIndex(x => x.UserId);
        });
        // WalletId is a plain nullable column (no FK) to avoid SQL Server multiple-
        // cascade-path errors. WalletService nulls it out when a wallet is deleted.
        b.Entity<Transaction>(e => e.HasIndex(x => x.WalletId));

        // ----- Tontine -----
        b.Entity<Tontine>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.Property(x => x.Currency).HasColumnType("char(3)").IsRequired();
            e.HasIndex(x => x.UserId);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(x => x.Members).WithOne(m => m.Tontine)
                .HasForeignKey(m => m.TontineId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<TontineMember>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.HasIndex(x => x.TontineId);
        });

        // ----- Person -----
        b.Entity<Person>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.Property(x => x.Phone).HasMaxLength(40);
            e.Property(x => x.BakongAccountId).HasMaxLength(100);
            e.Property(x => x.TelegramUsername).HasMaxLength(64);
            e.HasIndex(x => x.UserId);
            e.HasOne(x => x.User).WithMany(u => u.Persons)
                .HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        // ----- Debt -----
        b.Entity<Debt>(e =>
        {
            e.Property(x => x.Direction).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.Currency).HasColumnType("char(3)").IsRequired();
            // Matches the existing migration/schema and prevents provider-default
            // precision from silently changing or truncating weekly penalty rates.
            e.Property(x => x.PenaltyRate).HasColumnType("decimal(18,2)");
            e.Property(x => x.Note).HasMaxLength(500);
            e.HasIndex(x => x.UserId);
            e.HasIndex(x => x.PersonId);
            e.HasOne(x => x.User).WithMany(u => u.Debts)
                .HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Person).WithMany(p => p.Debts)
                .HasForeignKey(x => x.PersonId).OnDelete(DeleteBehavior.Restrict);
        });

        // ----- DebtPayment -----
        b.Entity<DebtPayment>(e =>
        {
            e.Property(x => x.Currency).HasColumnType("char(3)").IsRequired();
            e.Property(x => x.KhqrMd5).HasMaxLength(64);
            e.Property(x => x.Note).HasMaxLength(500);
            e.HasIndex(x => x.DebtId);
            // One payment per KHQR invoice — hard guard against double-settlement
            // when an on-demand check and the polling job race on the same md5.
            e.HasIndex(x => x.KhqrMd5).IsUnique().HasFilter("[KhqrMd5] IS NOT NULL");
            e.HasOne(x => x.Debt).WithMany(d => d.Payments)
                .HasForeignKey(x => x.DebtId).OnDelete(DeleteBehavior.Cascade);
        });

        // ----- KhqrInvoice -----
        b.Entity<KhqrInvoice>(e =>
        {
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.Currency).HasColumnType("char(3)").IsRequired();
            e.Property(x => x.Md5).HasMaxLength(64).IsRequired();
            e.Property(x => x.QrString).IsRequired();
            e.HasIndex(x => x.Md5).IsUnique();
            e.HasIndex(x => x.UserId);
            e.HasIndex(x => x.DebtId);
            e.HasOne(x => x.User).WithMany()
                .HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            // NoAction (not SetNull) to avoid multiple cascade paths to Users.
            e.HasOne(x => x.Debt).WithMany()
                .HasForeignKey(x => x.DebtId).OnDelete(DeleteBehavior.NoAction);
        });

        // ----- Notification -----
        b.Entity<Notification>(e =>
        {
            e.Property(x => x.Title).HasMaxLength(200).IsRequired();
            e.Property(x => x.Message).HasMaxLength(500).IsRequired();
            e.Property(x => x.ActionUrl).HasMaxLength(200);
            e.HasIndex(x => x.UserId);
            e.HasIndex(x => new { x.UserId, x.IsRead });
            e.HasOne(x => x.User).WithMany()
                .HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });
        // ----- Gift (social-obligation gifts / គ្រឿងជំនួន) -----
        b.Entity<Gift>(e =>
        {
            e.Property(x => x.Direction).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.EventType).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.Currency).HasColumnType("char(3)").IsRequired();
            e.Property(x => x.RateSnapshot).HasColumnType("decimal(18,6)");
            e.Property(x => x.EventName).HasMaxLength(200);
            e.Property(x => x.Note).HasMaxLength(500);
            e.HasIndex(x => x.UserId);
            e.HasIndex(x => x.PersonId);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            // Restrict (like Debt→Person) so a person with gift history can't be silently orphaned.
            e.HasOne(x => x.Person).WithMany().HasForeignKey(x => x.PersonId).OnDelete(DeleteBehavior.Restrict);
        });

        // ----- Budget -----
        b.Entity<Budget>(e =>
        {
            e.HasIndex(x => x.UserId);
            e.HasIndex(x => x.CategoryId);
            e.HasIndex(x => new { x.UserId, x.Month });
            e.HasOne(x => x.User).WithMany()
                .HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Category).WithMany()
                .HasForeignKey(x => x.CategoryId).OnDelete(DeleteBehavior.NoAction);
        });

        // ----- UserPreference -----
        b.Entity<UserPreference>(e =>
        {
            e.HasKey(x => x.UserId);
            e.HasOne(x => x.User).WithOne().HasForeignKey<UserPreference>(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.Property(x => x.DailyPresetsJson).HasColumnType("nvarchar(max)");
        });

        // ----- TransactionImage (compressed receipt photo, 1:1 with Transaction) -----
        b.Entity<TransactionImage>(e =>
        {
            e.HasIndex(x => x.TransactionId).IsUnique();
            e.HasOne(x => x.Transaction).WithOne()
                .HasForeignKey<TransactionImage>(x => x.TransactionId).OnDelete(DeleteBehavior.Cascade);
            e.Property(x => x.ContentType).HasMaxLength(50);
        });

        // ----- Product (saved product: photo + fixed price + category) -----
        b.Entity<Product>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.Property(x => x.Currency).HasColumnType("char(3)").IsRequired();
            e.Property(x => x.ImageContentType).HasMaxLength(50);
            e.Property(x => x.ImageContentType2).HasMaxLength(50);
            e.Property(x => x.ImageContentType3).HasMaxLength(50);
            e.HasIndex(x => x.UserId);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            // NoAction (not SetNull) to avoid multiple cascade paths to Users.
            e.HasOne(x => x.Category).WithMany().HasForeignKey(x => x.CategoryId).OnDelete(DeleteBehavior.NoAction);
        });

        // ----- TransactionCategoryMemory -----
        b.Entity<TransactionCategoryMemory>(e =>
        {
            e.HasIndex(x => new { x.UserId, x.Keyword }).IsUnique();
            e.HasIndex(x => x.UserId);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Category).WithMany().HasForeignKey(x => x.CategoryId).OnDelete(DeleteBehavior.NoAction);
            e.Property(x => x.Keyword).HasMaxLength(200).IsRequired();
        });
    }
}
